import type { GameMemory, GamePlugin, PluginSession } from '@gameslate/sdk/plugin';
import { seqlockSample } from '@gameslate/sdk/plugin';
import type { Bytes, GameState } from '@gameslate/sdk';
import { campaignForWads } from './campaigns.js';
import { readLoadedWads } from './loaded-wads.js';
import { namesFor, type GameNames } from './names.js';
import type { DoomRawSnapshot } from './decode.js';
import { findDoors, readDoors, type LevelDoor } from './doors-live.js';
import { readLevelLines } from './level-lines.js';
import { findOneTimeSwitches, readSwitches } from './switches-live.js';
import { readLevelRecords } from './records.js';
import { PagedMemory, ReadFailed } from './pages.js';
import { presentItems, readThings, type RawThing } from './things.js';

/** What a session remembers about the current level. */
interface LevelMemo {
    campaign: string | null;
    names: GameNames;
    secretSectors: number[];
    /** present-flags of placed items seen since the level started (so a taken item reads "gone") */
    itemsSeen: Set<string>;
    /** the level's one-time switches, by linedef index */
    switches: number[];
    doors: LevelDoor[];
    /** the door sectors seen opened in this run of the level: most shut again */
    doorsOpened: Set<number>;
}
import { decodeDoomSnapshot } from './decode.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { CHOCOLATE_DOOM_WASM32_BUILD } from './offsets-wasm32.js';
import { createWasmSession } from './source-wasm.js';

/* Reads dsda-doom's globals (offsets.ts) into a DoomRawSnapshot each poll. */

const PLAYER_READ_BYTES = O.player.secretcount + 4;
const MOBJ_READ_BYTES = O.mobj.health + 4;
const POINTER_FLOOR = 0x10000n;
/* the two clocks aren't read at one instant: a second's room */
const SAVE_AHEAD_TICS = 35;

type SymbolName = (typeof O.symbols)[number];

class DsdaMemory {
    private readonly paged: PagedMemory;

    constructor(
        private readonly reader: GameMemory,
        private readonly addrs: ReadonlyMap<SymbolName, bigint>,
    ) {
        this.paged = new PagedMemory(reader);
    }

    static open(reader: GameMemory): DsdaMemory | null {
        const addrs = new Map<SymbolName, bigint>();
        for (const name of O.symbols) {
            const addr = reader.resolveSymbol(name);
            if (addr === null) return null;
            addrs.set(name, addr);
        }
        return new DsdaMemory(reader, addrs);
    }

    addr(name: SymbolName): bigint {
        const a = this.addrs.get(name);
        if (a === undefined) throw new Error(`unresolved symbol ${name}`);
        return a;
    }

    bytes(addr: bigint, length: number): Bytes {
        const buf = this.reader.read(addr, length);
        if (!buf) throw new ReadFailed(`read ${length} bytes at 0x${addr.toString(16)}`);
        return buf;
    }

    /** The level's map objects, read by the page (pages.ts). */
    things(): RawThing[] {
        return this.paged.sample(bytes => readThings({ addr: name => this.addr(name), bytes }));
    }

    i32(name: SymbolName): number {
        return this.bytes(this.addr(name), 4).readInt32LE(0);
    }

    ptr(name: SymbolName): bigint | null {
        const p = this.bytes(this.addr(name), 8).readBigUInt64LE(0);
        return p > POINTER_FLOOR ? p : null;
    }

    refresh(): void {
        this.reader.refreshMappings();
    }
}

function ints(buf: Bytes, offset: number, count: number): number[] {
    return Array.from({ length: count }, (_, i) => buf.readInt32LE(offset + i * 4));
}

/** Indices of the map's secret sectors; SECF_WASSECRET is set on each at level load. */
function findSecretSectors(mem: DsdaMemory): number[] {
    const base = mem.ptr('sectors');
    const count = mem.i32('numsectors');
    if (base === null || count <= 0) return [];
    const buf = mem.bytes(base, count * O.sector.sizeof);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
        if (buf.readUInt32LE(i * O.sector.sizeof + O.sector.flags) & O.secf.wasSecret) out.push(i);
    }
    return out;
}

function readSectorFlags(mem: DsdaMemory, secretSectors: readonly number[]): number[] {
    const base = mem.ptr('sectors');
    const flags = Array<number>(Math.max(0, mem.i32('numsectors'))).fill(0);
    if (base === null) return flags;
    for (const i of secretSectors) {
        flags[i] = mem
            .bytes(base + BigInt(i * O.sector.sizeof + O.sector.flags), 4)
            .readUInt32LE(0);
    }
    return flags;
}

interface Mobj {
    x: number;
    y: number;
    z: number;
    angle: number;
    health: number;
}

function readMobj(mem: DsdaMemory, player: Bytes): Mobj | null {
    const mo = player.readBigUInt64LE(O.player.mo);
    if (mo <= POINTER_FLOOR) return null;
    const buf = mem.bytes(mo, MOBJ_READ_BYTES);
    return {
        x: buf.readInt32LE(O.mobj.x),
        y: buf.readInt32LE(O.mobj.y),
        z: buf.readInt32LE(O.mobj.z),
        angle: buf.readUInt32LE(O.mobj.angle),
        health: buf.readInt32LE(O.mobj.health),
    };
}

function readPlayer(mem: DsdaMemory, player: Bytes) {
    const mobj = readMobj(mem, player);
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

/* The other players in the game: each slot of playeringame[] that is set, but this PC's own. */
function readOthers(mem: DsdaMemory, consolePlayer: number): DoomRawSnapshot['others'] {
    const ingame = mem.bytes(mem.addr('playeringame'), O.maxPlayers * O.playeringameEntryBytes);
    const others: DoomRawSnapshot['others'][number][] = [];
    for (let slot = 0; slot < O.maxPlayers; slot++) {
        if (slot === consolePlayer || ingame.readInt32LE(slot * O.playeringameEntryBytes) === 0)
            continue;
        const player = mem.bytes(
            mem.addr('players') + BigInt(slot * O.player.sizeof),
            O.player.mo + 8,
        );
        const m = readMobj(mem, player);
        others.push({ slot, mobj: m && { x: m.x, y: m.y, z: m.z, angle: m.angle } });
    }
    return others;
}

function readSnapshot(mem: DsdaMemory, level: LevelMemo, levelTimeTics: number): DoomRawSnapshot {
    const { campaign, names, secretSectors, itemsSeen } = level;
    const things = mem.i32('gamestate') === O.gamestate.level ? mem.things() : [];
    for (const key of presentItems(things)) itemsSeen.add(key);
    const consolePlayer = mem.i32('consoleplayer');
    const playerAddr = mem.addr('players') + BigInt(consolePlayer * O.player.sizeof);
    return {
        timestamp: Date.now(),
        campaign,
        names,
        gamestate: mem.i32('gamestate'),
        gamemode: mem.i32('gamemode'),
        menuActive: mem.i32('menuactive'),
        demoPlayback: mem.i32('demoplayback'),
        skill: mem.i32('gameskill'),
        episode: mem.i32('gameepisode'),
        map: mem.i32('gamemap'),
        totalKills: mem.i32('totalkills'),
        totalItems: mem.i32('totalitems'),
        totalSecrets: mem.i32('totalsecret'),
        levelTimeTics,
        ...readPlayer(mem, mem.bytes(playerAddr, PLAYER_READ_BYTES)),
        consolePlayer,
        others: readOthers(mem, consolePlayer),
        sectorFlags: readSectorFlags(mem, secretSectors),
        things,
        itemsSeen: [...itemsSeen],
        /* at 0 the level's lines may still be loading, and one not filled in yet reads as used */
        switches: levelTimeTics > 0 ? readSwitches(mem, level.switches) : [],
        doors: levelTimeTics > 0 ? readDoors(mem, level.doors, level.doorsOpened) : [],
        records: readLevelRecords(mem.addr('wad_stats'), (addr, length) => mem.bytes(addr, length)),
    };
}

function orNullOnReadFailure<T>(read: () => T): T | null {
    try {
        return read();
    } catch (e) {
        if (e instanceof ReadFailed) return null;
        throw e;
    }
}

function createSession(reader: GameMemory): PluginSession | null {
    /* the core's engine build, read from a page: its own layout (offsets-wasm32.ts) */
    if (reader.buildId === CHOCOLATE_DOOM_WASM32_BUILD) return createWasmSession(reader);
    const mem = DsdaMemory.open(reader);
    if (!mem) return null;
    let mapKey = '';
    const level: LevelMemo = {
        campaign: null,
        names: namesFor(null),
        secretSectors: [],
        itemsSeen: new Set(),
        switches: [],
        doors: [],
        doorsOpened: new Set(),
    };
    let lastTime = 0;
    let lastGametic = 0;
    /* whether the level's tables have been scanned since it was loaded */
    let scanned = false;
    const poll = (): GameState | null => {
        mem.refresh();
        const wads = readLoadedWads(mem);
        /* still starting up: no IWAD yet, or no map while it says a level is on (its PWADs may be
         * still to come) */
        const starting = mem.i32('gamestate') === O.gamestate.level && mem.i32('gamemap') === 0;
        if (wads === null || starting) return null;
        level.campaign = campaignForWads(wads);
        level.names = namesFor(wads[0] ?? null);
        /* a demo's run of a map is its own: what its marine saw isn't the player's (DOOM-12) */
        const demo = mem.i32('demoplayback') !== 0;
        const key = `${mem.i32('gameepisode')}/${mem.i32('gamemap')}/${mem.ptr('sectors')}/${demo}`;
        const time = mem.i32('leveltime');
        if (key !== mapKey) {
            level.itemsSeen = new Set();
            level.secretSectors = [];
            level.switches = [];
            level.doors = [];
            level.doorsOpened = new Set();
            scanned = false;
            mapKey = key;
        }
        /*
         * The clock back at 0 or behind is the same map begun again or an older save. At 0 the
         * level may still be loading (its sectors and lines there, not yet filled in), so the scan
         * waits. One that a failed read stops is made again on the next poll. Ahead by more than the
         * game has run since is a save from later in the level.
         */
        const gametic = mem.i32('gametic');
        const ahead = time - lastTime > gametic - lastGametic + SAVE_AHEAD_TICS;
        if (time === 0 || time < lastTime || ahead) {
            scanned = false;
            level.doorsOpened = new Set();
        }
        lastTime = time;
        lastGametic = gametic;
        if (!scanned && time > 0) {
            level.secretSectors = findSecretSectors(mem);
            const lines = readLevelLines(mem);
            /* the same level scanned again keeps what it knew: a used line whose front side another
             * line shares can't be told again */
            level.switches = [...new Set([...level.switches, ...findOneTimeSwitches(lines)])];
            level.doors = findDoors(mem, lines, level.doors);
            scanned = true;
        }
        const sampled = seqlockSample(
            () => mem.i32('leveltime'),
            () => readSnapshot(mem, level, mem.i32('leveltime')),
        );
        if (!sampled) return null;
        for (const d of sampled.value.doors ?? []) if (d.opened) level.doorsOpened.add(d.sector);
        return decodeDoomSnapshot(sampled.value);
    };
    return {
        poll: () => orNullOnReadFailure(poll),
        close: () => undefined,
    };
}

export const doomPlugin: GamePlugin = {
    gameId: 'doom',
    stateSchemaVersion: 1,
    capabilities: ['location', 'map_2d', 'inventory', 'stats', 'chat_chips', 'objectives'],
    /*
     * dsda-doom's own Linux downloads (the AppImages on its releases page) and one build of ours,
     * v0.30.1 at commit 8ed581ad made on the PC in an Arch container (RelWithDebInfo). All three
     * keep their symbol table and lay every struct out as offsets.ts says, which says how that was
     * proved. Any other build refuses to attach (memory-offsets.md).
     */
    supportedBuildIds: new Map([
        ['dcd412d2aaff34498f5af3070a5de2a5e0bea520', { region: 'dsda-doom 0.30.1' }],
        ['7cfc07a44f9ad7a4c9f31425e9877c716078e6a7', { region: 'dsda-doom 0.30.2' }],
        ['4c82b6ce72a4173179c49c6b13538376fe92e3e4', { region: 'dsda-doom 0.30.1 (our build)' }],
        [CHOCOLATE_DOOM_WASM32_BUILD, { region: 'Chocolate Doom (WebAssembly, the demo page)' }],
    ]),
    executableHints: ['dsda-doom'],
    unsupportedExecutables: [
        {
            /* Steam's DOOM + DOOM II launches the KEX re-release under Proton */
            executable: 'doom.exe',
            reason: "DOOM + DOOM II (the KEX re-release) is closed source, so GameSlate can't read it. Play the same WADs in dsda-doom instead.",
        },
        {
            /* Steam's DOOM 64 is the same closed-source KEX engine */
            executable: 'DOOM64_x64.exe',
            reason: "DOOM 64 (the KEX release) is closed source, so GameSlate can't read it.",
        },
    ],
    createSession,
};
