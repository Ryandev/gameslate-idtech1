import { seqlockSample } from '@mabelguide/sdk/plugin';
import type { GameMemory, PluginSession } from '@mabelguide/sdk/plugin';
import type { Bytes, GameState } from '@mabelguide/sdk';
import { campaignForWads, wadsFromCommandLine } from './campaigns.js';
import { namesFor, type GameNames } from './names.js';
import { decodeDoomSnapshot, type DoomRawSnapshot } from './decode.js';
import { DSDA_0_30_1 as DSDA } from './offsets.js';
import { CHOCOLATE_DOOM_WASM32 as O } from './offsets-wasm32.js';
import type { RawThing } from './things.js';
import { presentItems } from './things.js';

/*
 * Chocolate Doom in WebAssembly (offsets-wasm32.ts): the same snapshot as source.ts reads from
 * dsda-doom, from a 32-bit layout. Addresses of globals come from the core (the engine's build
 * writes them), never from a scan; a read that fails drops that poll.
 */

const PLAYER_READ_BYTES = O.player.secretcount + 4;
const MOBJ_READ_BYTES = O.mobj.spawnpoint + 8;
/* a pointer below the first data of the program is not one */
const POINTER_FLOOR = 0x10000;
const MAX_THINGS = 8192;
/* vanilla's sector special for a secret */
const SECRET_SPECIAL = 9;
/* campaigns whose maps are MAP01-MAP32 (GameMode commercial); the rest are ExMy */
const COMMERCIAL = new Set([
    'doom2',
    'tnt',
    'plutonia',
    'nerve',
    'masterlevels',
    'id1',
    'freedoom2',
]);

type SymbolName = (typeof O.symbols)[number];

class ReadFailed extends Error {}

class WasmMemory {
    private constructor(
        private readonly reader: GameMemory,
        private readonly addrs: ReadonlyMap<SymbolName, number>,
    ) {}

    static open(reader: GameMemory): WasmMemory | null {
        const addrs = new Map<SymbolName, number>();
        for (const name of O.symbols) {
            const a = reader.resolveSymbol(name);
            if (a === null) return null;
            addrs.set(name, Number(a));
        }
        return new WasmMemory(reader, addrs);
    }

    addr(name: SymbolName): number {
        const a = this.addrs.get(name);
        if (a === undefined) throw new Error(`unresolved symbol ${name}`);
        return a;
    }

    bytes(addr: number, length: number): Bytes {
        const buf = this.reader.read(BigInt(addr), length);
        if (!buf) throw new ReadFailed(`read ${length} bytes at 0x${addr.toString(16)}`);
        return buf;
    }

    i32(name: SymbolName): number {
        return this.bytes(this.addr(name), 4).readInt32LE(0);
    }

    ptr(at: number): number | null {
        const p = this.bytes(at, 4).readUInt32LE(0);
        return p > POINTER_FLOOR ? p : null;
    }
}

/** What the engine's table says of a kind of thing. */
interface WasmInfo {
    doomednum: number;
    spawnHealth: number;
}

function readThing(mem: WasmMemory, addr: number, infoOf: (info: number) => WasmInfo): RawThing {
    const b = mem.bytes(addr, MOBJ_READ_BYTES);
    const info = infoOf(b.readUInt32LE(O.mobj.info));
    const sp = O.mobj.spawnpoint;
    return {
        addr: BigInt(addr),
        x: b.readInt32LE(O.mobj.x),
        y: b.readInt32LE(O.mobj.y),
        z: b.readInt32LE(O.mobj.z),
        angle: b.readUInt32LE(O.mobj.angle),
        doomednum: info.doomednum,
        flags: BigInt(b.readInt32LE(O.mobj.flags)),
        health: b.readInt32LE(O.mobj.health),
        /* vanilla has no skill or map that changes it */
        fullHealth: info.spawnHealth,
        /* the page isn't told where the engine's states are, so no boss is said to be in a fight */
        awake: null,
        /* mapthing_t holds map units in shorts, not fixed point */
        spawn: { x: b.readInt16LE(sp), y: b.readInt16LE(sp + 2), type: b.readInt16LE(sp + 6) },
    };
}

/** Every map object on the thinker list: a thinker whose function is the engine's mobj thinker. */
function readThings(mem: WasmMemory): RawThing[] {
    const head = mem.addr('thinkercap');
    const mobjThinker = mem.addr('P_MobjThinker');
    const infoCache = new Map<number, WasmInfo>();
    const readInfo = (at: number): WasmInfo => {
        const b = mem.bytes(at, O.mobjinfo.readBytes);
        return {
            doomednum: b.readInt32LE(O.mobjinfo.doomednum),
            spawnHealth: b.readInt32LE(O.mobjinfo.spawnhealth),
        };
    };
    const infoOf = (at: number): WasmInfo => {
        let info = infoCache.get(at);
        if (info === undefined) {
            info = at === 0 ? { doomednum: -1, spawnHealth: 0 } : readInfo(at);
            infoCache.set(at, info);
        }
        return info;
    };
    const things: RawThing[] = [];
    let cur = mem.bytes(head + O.thinker.next, 4).readUInt32LE(0);
    for (let i = 0; cur !== head && cur !== 0 && i < MAX_THINGS; i++) {
        const t = mem.bytes(cur, O.thinker.function + 4);
        if (t.readUInt32LE(O.thinker.function) === mobjThinker) {
            things.push(readThing(mem, cur, infoOf));
        }
        cur = t.readUInt32LE(O.thinker.next);
    }
    return things;
}

const ints = (buf: Bytes, offset: number, count: number): number[] =>
    Array.from({ length: count }, (_, i) => buf.readInt32LE(offset + i * 4));

function readSectors(mem: WasmMemory): { base: number; count: number } | null {
    const base = mem.ptr(mem.addr('sectors'));
    const count = mem.i32('numsectors');
    return base === null || count <= 0 ? null : { base, count };
}

/** The map's secret sectors, found at level start (a found secret's special is cleared). */
function findSecretSectors(mem: WasmMemory): number[] {
    const sectors = readSectors(mem);
    if (!sectors) return [];
    const buf = mem.bytes(sectors.base, sectors.count * O.sector.sizeof);
    const out: number[] = [];
    for (let i = 0; i < sectors.count; i++) {
        if (buf.readInt16LE(i * O.sector.sizeof + O.sector.special) === SECRET_SPECIAL) out.push(i);
    }
    return out;
}

/* decode.ts reads dsda-doom's sector flags: wasSecret on every secret, secret while not found */
function sectorFlags(mem: WasmMemory, secret: readonly number[]): number[] {
    const sectors = readSectors(mem);
    const flags = Array<number>(Math.max(0, mem.i32('numsectors'))).fill(0);
    if (!sectors) return flags;
    for (const i of secret) {
        const special = mem
            .bytes(sectors.base + i * O.sector.sizeof + O.sector.special, 2)
            .readInt16LE(0);
        flags[i] = DSDA.secf.wasSecret | (special === SECRET_SPECIAL ? DSDA.secf.secret : 0);
    }
    return flags;
}

/* a player's map object: where they stand and face, and its health; null with none (menus) */
function readPlayerMobj(mem: WasmMemory, player: Bytes) {
    const mo = player.readUInt32LE(O.player.mo);
    const mobj = mo > POINTER_FLOOR ? mem.bytes(mo, O.mobj.health + 4) : null;
    return (
        mobj && {
            x: mobj.readInt32LE(O.mobj.x),
            y: mobj.readInt32LE(O.mobj.y),
            z: mobj.readInt32LE(O.mobj.z),
            angle: mobj.readUInt32LE(O.mobj.angle),
            health: mobj.readInt32LE(O.mobj.health),
        }
    );
}

function readPlayer(mem: WasmMemory, player: Bytes) {
    const mobj = readPlayerMobj(mem, player);
    return {
        health: mobj ? mobj.health : player.readInt32LE(O.player.health),
        armor: player.readInt32LE(O.player.armorpoints),
        cards: ints(player, O.player.cards, O.counts.cards),
        backpack: player.readInt32LE(O.player.backpack),
        readyWeapon: player.readInt32LE(O.player.readyweapon),
        weaponOwned: ints(player, O.player.weaponowned, O.counts.weapons),
        ammo: ints(player, O.player.ammo, O.counts.ammo),
        maxAmmo: ints(player, O.player.maxammo, O.counts.ammo),
        kills: player.readInt32LE(O.player.killcount),
        items: player.readInt32LE(O.player.itemcount),
        secrets: player.readInt32LE(O.player.secretcount),
        mobj: mobj && { x: mobj.x, y: mobj.y, z: mobj.z, angle: mobj.angle },
    };
}

/* The other players in the game: each slot of playeringame[] that is set, but this page's own. */
function readOthers(mem: WasmMemory, consolePlayer: number): DoomRawSnapshot['others'] {
    const ingame = mem.bytes(mem.addr('playeringame'), O.maxPlayers * O.playeringameEntryBytes);
    const others: DoomRawSnapshot['others'][number][] = [];
    for (let slot = 0; slot < O.maxPlayers; slot++) {
        if (slot === consolePlayer || ingame.readInt32LE(slot * O.playeringameEntryBytes) === 0)
            continue;
        const player = mem.bytes(mem.addr('players') + slot * O.player.sizeof, O.player.mo + 4);
        const m = readPlayerMobj(mem, player);
        others.push({ slot, mobj: m && { x: m.x, y: m.y, z: m.z, angle: m.angle } });
    }
    return others;
}

interface Level {
    campaign: string | null;
    names: GameNames;
    secret: number[];
    itemsSeen: Set<string>;
}

function readSnapshot(mem: WasmMemory, level: Level, gamemode: number): DoomRawSnapshot {
    const things = mem.i32('gamestate') === DSDA.gamestate.level ? readThings(mem) : [];
    for (const key of presentItems(things)) level.itemsSeen.add(key);
    const consolePlayer = mem.i32('consoleplayer');
    const playerAddr = mem.addr('players') + consolePlayer * O.player.sizeof;
    return {
        timestamp: Date.now(),
        campaign: level.campaign,
        names: level.names,
        gamestate: mem.i32('gamestate'),
        gamemode,
        menuActive: mem.i32('menuactive'),
        demoPlayback: mem.i32('demoplayback'),
        skill: mem.i32('gameskill'),
        episode: mem.i32('gameepisode'),
        map: mem.i32('gamemap'),
        totalKills: mem.i32('totalkills'),
        totalItems: mem.i32('totalitems'),
        totalSecrets: mem.i32('totalsecret'),
        levelTimeTics: mem.i32('leveltime'),
        ...readPlayer(mem, mem.bytes(playerAddr, PLAYER_READ_BYTES)),
        consolePlayer,
        others: readOthers(mem, consolePlayer),
        sectorFlags: sectorFlags(mem, level.secret),
        things,
        itemsSeen: [...level.itemsSeen],
    };
}

/** A session over the engine's memory; null when the core cannot say where a global lives. */
export function createWasmSession(reader: GameMemory): PluginSession | null {
    const mem = WasmMemory.open(reader);
    if (!mem) return null;
    const wads = wadsFromCommandLine(reader.commandLine);
    const campaign = wads.length > 0 ? campaignForWads(wads) : null;
    /* the engine does not export its game mode: the maps' names follow from the campaign */
    const gamemode =
        campaign !== null && COMMERCIAL.has(campaign)
            ? DSDA.gamemode.commercial
            : DSDA.gamemode.retail;
    const level: Level = {
        campaign,
        names: namesFor(wads[0] ?? null),
        secret: [],
        itemsSeen: new Set(),
    };
    let mapKey = '';
    const poll = (): GameState | null => {
        const sectors = mem.ptr(mem.addr('sectors'));
        /* a demo's run of a map is its own: what its marine saw isn't the player's (DOOM-12) */
        const demo = mem.i32('demoplayback') !== 0;
        const key = `${mem.i32('gameepisode')}/${mem.i32('gamemap')}/${sectors}/${demo}`;
        if (key !== mapKey) {
            level.secret = findSecretSectors(mem);
            level.itemsSeen = new Set();
            mapKey = key;
        }
        const sampled = seqlockSample(
            () => mem.i32('leveltime'),
            () => readSnapshot(mem, level, gamemode),
        );
        return sampled ? decodeDoomSnapshot(sampled.value) : null;
    };
    return {
        poll: () => {
            try {
                return poll();
            } catch (e) {
                if (e instanceof ReadFailed) return null;
                throw e;
            }
        },
        close: () => undefined,
    };
}
