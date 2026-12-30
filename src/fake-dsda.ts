import { Bytes } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';
import { DSDA_0_30_1 as O } from './offsets.js';

/* A fake dsda-doom process: globals, one player, its mobj and three sectors, laid out per offsets.ts. */
const PAGE_BYTES = 4096n;
const BASE = 0x400000n;
const PLAYERS = 0x500000n;
const MOBJ = 0x600000n;
const SECTORS = 0x700000n;
const THINKERS = 0x800000n;
const PLAYERINGAME = 0x4f0000n;
const WAD_STATS = 0x4e0000n;
const MAP_STATS = 0xc00000n;
const LINES = 0xd00000n;
const LINE_COUNT = 4;
const WAD_FILES = 0xf00000n;
/* close enough to a page's end that a long name runs over it */
const WAD_NAMES = 0xf10fe0n;
const SIDES = 0xe00000n;
/* a line's front side: another index than the line's own, so one taken for the other is caught */
const SIDE_COUNT = LINE_COUNT + 3;
const frontSideOf = (line: number) => SIDE_COUNT - 1 - line;
/* the other marines' map objects, one per slot (slot 0 is the player's, at MOBJ) */
export const PARTNER_MOBJ = 0x610000n;
const MOBJ_THINKER_FN = 0x900000n;
export const IMP = 0xa00000n;
const STIMPACK = 0xa01000n;
export const INFO_IMP = 0xb00000n;
const INFO_STIMPACK = 0xb00100n;
export const STATES = 0xb10000n;
const STATE_COUNT = 4;
/* the functions the fake's states run: one that waits (states 0 and 1), one that chases (2, 3) */
const LOOK_FN = 0x910000n;
const CHASE_FN = 0x920000n;
export const HEAD = THINKERS + BigInt(O.thinker.classAll * O.thinker.sizeof);

export class FakeMemory {
    private readonly regions: Array<{ at: bigint; buf: Buffer }> = [];
    readonly symbols = new Map<string, bigint>();

    region(at: bigint, size: number): Buffer {
        const buf = Buffer.alloc(size);
        /* the newest first: a region laid again (setWads) replaces the last */
        this.regions.unshift({ at, buf });
        return buf;
    }

    global(name: string, value: number | bigint): void {
        const at = BASE + BigInt(this.symbols.size * 16);
        const buf = this.region(at, 8);
        if (typeof value === 'bigint') buf.writeBigUInt64LE(value);
        else buf.writeInt32LE(value);
        this.symbols.set(name, at);
    }

    /** The live bytes at an address inside a region (writes change what the game "has"). */
    at(address: bigint, length: number): Buffer {
        const r = this.regions.find(
            x => address >= x.at && address + BigInt(length) <= x.at + BigInt(x.buf.length),
        );
        if (!r) throw new Error(`nothing at 0x${address.toString(16)}`);
        const start = Number(address - r.at);
        return r.buf.subarray(start, start + length);
    }

    /** The game's memory as the core hands it to the plugin (a copy per read, as the core's). */
    memory(commandLine: readonly string[] = []): GameMemory {
        return {
            /* the build source.ts verified: the core only starts a session for a verified build */
            buildId: '4c82b6ce72a4173179c49c6b13538376fe92e3e4',
            commandLine,
            moduleBase: 0n,
            refreshMappings: () => undefined,
            isValidRange: () => true,
            resolveSymbol: name => this.symbols.get(name) ?? null,
            read: (address, length) => this.read(address, length),
            readMany: (addresses, length) => addresses.map(at => this.read(at, length)),
        };
    }

    /* memory is mapped by the page: one any region touches is readable to its end, 0 where nothing
     * was laid, and one none does fails the read */
    private read(address: bigint, length: number): Bytes | null {
        const end = address + BigInt(length);
        for (let page = address - (address % PAGE_BYTES); page < end; page += PAGE_BYTES)
            if (!this.regions.some(r => r.at < page + PAGE_BYTES && r.at + BigInt(r.buf.length) > page))
                return null;
        const out = new Uint8Array(length);
        /* the oldest first, so the newest lies over it */
        for (const { at, buf } of [...this.regions].reverse()) {
            const from = at > address ? at : address;
            const to = at + BigInt(buf.length) < end ? at + BigInt(buf.length) : end;
            if (from < to)
                out.set(buf.subarray(Number(from - at), Number(to - at)), Number(from - address));
        }
        return new Bytes(out);
    }
}

/** `memory` with one address no read can cover, and how often one tried. */
export function unreadableAt(memory: GameMemory, at: bigint): { memory: GameMemory; tries: () => number } {
    let tries = 0;
    const read: GameMemory['read'] = (address, length) => {
        if (at < address || at >= address + BigInt(length)) return memory.read(address, length);
        tries++;
        return null;
    };
    return {
        memory: { ...memory, read, readMany: (all, length) => all.map(a => read(a, length)) },
        tries: () => tries,
    };
}

export function fakeDoom(): FakeMemory {
    const mem = new FakeMemory();
    mem.global('players', 0);
    mem.symbols.set('players', PLAYERS);
    const globals: Record<string, number> = {
        consoleplayer: 0,
        gamestate: O.gamestate.level,
        gamemode: O.gamemode.commercial,
        gameskill: 2,
        gameepisode: 1,
        gamemap: 1,
        leveltime: 700,
        gametic: 5000,
        totalkills: 19,
        totalitems: 9,
        totalsecret: 5,
        numsectors: 3,
        menuactive: 0,
        demoplayback: 0,
    };
    for (const [name, v] of Object.entries(globals)) mem.global(name, v);
    mem.global('sectors', SECTORS);

    mem.symbols.set('playeringame', PLAYERINGAME);
    mem.region(PLAYERINGAME, O.maxPlayers * O.playeringameEntryBytes).writeInt32LE(1, 0);
    const player = mem.region(PLAYERS, O.maxPlayers * O.player.sizeof);
    player.writeBigUInt64LE(MOBJ, O.player.mo);
    player.writeInt32LE(100, O.player.armorpoints);
    player.writeInt32LE(1, O.player.cards + 2 * 4);
    player.writeInt32LE(1, O.player.weaponowned + 8 * 4);
    player.writeInt32LE(8, O.player.readyweapon);
    player.writeInt32LE(5, O.player.killcount);
    player.writeInt32LE(2, O.player.secretcount);

    const mobj = mem.region(MOBJ, O.mobj.health + 4);
    mobj.writeInt32LE(-64 * 65536, O.mobj.x);
    mobj.writeInt32LE(128 * 65536, O.mobj.y);
    mobj.writeUInt32LE(0x80000000, O.mobj.angle);
    mobj.writeInt32LE(73, O.mobj.health);

    const sectors = mem.region(SECTORS, 3 * O.sector.sizeof);
    sectors.writeUInt32LE(O.secf.wasSecret, 1 * O.sector.sizeof + O.sector.flags);
    sectors.writeUInt32LE(O.secf.wasSecret | O.secf.secret, 2 * O.sector.sizeof + O.sector.flags);
    mem.global('lines', LINES);
    mem.global('numlines', LINE_COUNT);
    const lines = mem.region(LINES, LINE_COUNT * O.line.sizeof);
    for (let i = 0; i < LINE_COUNT; i++) {
        lines.writeInt32LE(frontSideOf(i), i * O.line.sizeof + O.line.frontSide);
        lines.writeInt32LE(-1, i * O.line.sizeof + O.line.backSide);
    }
    mem.global('sides', SIDES);
    mem.global('numsides', SIDE_COUNT);
    /* the sides no line's front is: side n faces sector n */
    const sides = mem.region(SIDES, SIDE_COUNT * O.side.sizeof);
    for (let i = 0; i < SIDE_COUNT; i++)
        sides.writeBigUInt64LE(
            SECTORS + BigInt((i % 3) * O.sector.sizeof),
            i * O.side.sizeof + O.side.sector,
        );
    mem.symbols.set('wad_stats', WAD_STATS);
    mem.region(WAD_STATS, O.wadStats.sizeof);
    addThings(mem);
    mem.global('wadfiles', 0n);
    mem.global('numwadfiles', 0);
    setWads(mem, [['doom2.wad', O.wadSource.iwad]]);
    return mem;
}

/* the bytes from an address to the end of its page */
const pageRest = (at: bigint): number => Number((PAGE_BYTES - (at % PAGE_BYTES)) % PAGE_BYTES);

/** Gives the game its list of loaded files, in order: each one's path and where it came from. */
export function setWads(mem: FakeMemory, wads: readonly (readonly [name: string, source: number])[]): void {
    const table = mem.region(WAD_FILES, Math.max(1, wads.length) * O.wadfile.sizeof);
    wads.forEach(([name, source], i) => {
        const at = WAD_NAMES + BigInt(i * 0x2000);
        /* nothing after the page the name ends in: a read past it fails, as at the end of the heap */
        const bytes = Buffer.from(`${name}\0`);
        mem.region(at, bytes.length + pageRest(at + BigInt(bytes.length))).set(bytes);
        table.writeBigUInt64LE(at, i * O.wadfile.sizeof + O.wadfile.name);
        table.writeInt32LE(source, i * O.wadfile.sizeof + O.wadfile.source);
    });
    const list = mem.symbols.get('wadfiles');
    if (list === undefined) throw new Error('no wadfiles');
    mem.at(list, 8).writeBigUInt64LE(wads.length === 0 ? 0n : WAD_FILES);
    setGlobal(mem, 'numwadfiles', wads.length);
}

/** Puts a marine in `slot` of the game, standing at (x, y) in map units, facing north. */
export function addMarine(mem: FakeMemory, slot: number, x: number, y: number): void {
    mem.at(PLAYERINGAME + BigInt(slot * O.playeringameEntryBytes), 4).writeInt32LE(1, 0);
    const at = PARTNER_MOBJ + BigInt(slot * 0x100);
    const mobj = mem.region(at, O.mobj.health + 4);
    mobj.writeInt32LE(x * 65536, O.mobj.x);
    mobj.writeInt32LE(y * 65536, O.mobj.y);
    mobj.writeUInt32LE(0x40000000, O.mobj.angle);
    mem.at(PLAYERS + BigInt(slot * O.player.sizeof + O.player.mo), 8).writeBigUInt64LE(at, 0);
}

/** Sets a sector's flags word. */
export function setSectorFlags(mem: FakeMemory, sector: number, flags: number): void {
    mem.at(SECTORS + BigInt(sector * O.sector.sizeof + O.sector.flags), 4).writeUInt32LE(flags);
}

/** Gives a line its special as a level load does: on the line, and on its front side for good. */
export function loadLine(mem: FakeMemory, line: number, special: number): void {
    setLineSpecial(mem, line, special);
    setFrontSideSpecial(mem, line, special);
}

/** Sets the special a line's front side keeps, as another line that shares the side does. */
export function setFrontSideSpecial(mem: FakeMemory, line: number, special: number): void {
    const at = SIDES + BigInt(frontSideOf(line) * O.side.sizeof + O.side.special);
    mem.at(at, 4).writeInt32LE(special);
}

/** Sets a line's special alone: 0 once a one-time line has been used. */
export function setLineSpecial(mem: FakeMemory, line: number, special: number): void {
    mem.at(LINES + BigInt(line * O.line.sizeof + O.line.special), 2).writeUInt16LE(special);
}

/** Gives a line the sector behind it (0 to 2). */
export function setBackSector(mem: FakeMemory, line: number, sector: number): void {
    mem.at(LINES + BigInt(line * O.line.sizeof + O.line.backSide), 4).writeInt32LE(sector);
}

/** Gives a line the tag it finds its sectors by. */
export function setLineTag(mem: FakeMemory, line: number, tag: number): void {
    mem.at(LINES + BigInt(line * O.line.sizeof + O.line.tag), 4).writeInt32LE(tag);
}

/** Counts a player's press of a line, or a walk over it, as the engine does. */
export function countUse(mem: FakeMemory, line: number): void {
    const count = mem.at(LINES + BigInt(line * O.line.sizeof + O.line.playerActivations), 1);
    count.writeUInt8(count.readUInt8(0) + 1);
}

/** Sets parts of a sector: its floor and ceiling in map units, its tag, whether its ceiling moves. */
export function setSector(
    mem: FakeMemory,
    sector: number,
    to: { floor?: number; ceiling?: number; tag?: number; moving?: boolean },
): void {
    const row = mem.at(SECTORS + BigInt(sector * O.sector.sizeof), O.sector.sizeof);
    if (to.floor !== undefined) row.writeInt32LE(to.floor * 65536, O.sector.floorheight);
    if (to.ceiling !== undefined) row.writeInt32LE(to.ceiling * 65536, O.sector.ceilingheight);
    if (to.tag !== undefined) row.writeInt16LE(to.tag, O.sector.tag);
    if (to.moving !== undefined)
        row.writeBigUInt64LE(to.moving ? THINKERS : 0n, O.sector.ceilingdata);
}

/** Sets a global int the fake already has. */
export function setGlobal(mem: FakeMemory, name: string, value: number): void {
    const at = mem.symbols.get(name);
    if (at === undefined) throw new Error(`no global ${name}`);
    mem.at(at, 4).writeInt32LE(value);
}

/** Fills the engine's table of levels: each row the map's lump name and its map_stats_t ints, by offset. */
export function setMapStats(
    mem: FakeMemory,
    rows: readonly { lump: string; ints?: readonly (readonly [offset: number, value: number])[] }[],
    count = rows.length,
): void {
    const table = mem.region(MAP_STATS, Math.max(1, rows.length) * O.mapStats.sizeof);
    rows.forEach(({ lump, ints = [] }, i) => {
        const at = i * O.mapStats.sizeof;
        table.write(lump, at + O.mapStats.lump, 'latin1');
        for (const [offset, value] of ints) table.writeInt32LE(value, at + offset);
    });
    mem.at(WAD_STATS + BigInt(O.wadStats.maps), 8).writeBigUInt64LE(MAP_STATS);
    mem.at(WAD_STATS + BigInt(O.wadStats.mapCount), 4).writeInt32LE(count);
}

/* The all-thinkers list: head → a live Imp → a Stimpack placed at (64, 96) → head. */
function addThings(mem: FakeMemory): void {
    mem.symbols.set('thinkerclasscap', THINKERS);
    mem.symbols.set('P_MobjThinker', MOBJ_THINKER_FN);
    const classes = mem.region(THINKERS, (O.thinker.classAll + 1) * O.thinker.sizeof);
    classes.writeBigUInt64LE(IMP, O.thinker.classAll * O.thinker.sizeof + O.thinker.next);
    const mobj = (at: bigint, next: bigint, info: bigint) => {
        const b = mem.region(at, O.mobj.readBytes);
        b.writeBigUInt64LE(next, O.thinker.next);
        b.writeBigUInt64LE(MOBJ_THINKER_FN, O.thinker.function);
        b.writeBigUInt64LE(info, O.mobj.info);
        b.writeInt32LE(65536, O.mobj.spawnHealth);
        return b;
    };
    const imp = mobj(IMP, STIMPACK, INFO_IMP);
    imp.writeInt32LE(320 * 65536, O.mobj.x);
    imp.writeInt32LE(-128 * 65536, O.mobj.y);
    imp.writeBigUInt64LE(O.mf.countKill, O.mobj.flags);
    imp.writeInt32LE(60, O.mobj.health);
    const stim = mobj(STIMPACK, HEAD, INFO_STIMPACK);
    stim.writeBigUInt64LE(O.mf.special, O.mobj.flags);
    stim.writeInt32LE(64 * 65536, O.mobj.spawnX);
    stim.writeInt32LE(96 * 65536, O.mobj.spawnY);
    stim.writeInt16LE(2011, O.mobj.spawnType);
    const info = (at: bigint, type: number, health: number) => {
        const b = mem.region(at, O.mobjinfo.readBytes);
        b.writeInt32LE(type, O.mobjinfo.doomednum);
        b.writeInt32LE(health, O.mobjinfo.spawnhealth);
    };
    info(INFO_IMP, 3001, 60);
    info(INFO_STIMPACK, 2011, 1000);
    mem.global('states', STATES);
    const states = mem.region(STATES, STATE_COUNT * O.state.sizeof);
    for (let i = 0; i < STATE_COUNT; i++)
        states.writeBigUInt64LE(i < 2 ? LOOK_FN : CHASE_FN, i * O.state.sizeof + O.state.action);
}

const CROWD = 0x10000000n;
/* as dsda-doom's heap lays them: 512 bytes apart, so one in eight runs over a page's end, and one
 * in ten far from the rest */
const CROWD_STRIDE = 512n;
const CROWD_FIRST = 0x128n;
const FAR = 0x1000000n;
/** Where the crowd's nth monster is. */
export const crowdAt = (n: number): bigint =>
    CROWD + CROWD_FIRST + BigInt(n) * CROWD_STRIDE + (n % 10 === 9 ? FAR : 0n);

/** Puts `count` more Imps in the level, no two alike in place or health, before the one it has. */
export function addCrowd(mem: FakeMemory, count: number): void {
    for (let n = 0; n < count; n++) {
        const imp = mem.region(crowdAt(n), O.mobj.readBytes);
        imp.set(mem.at(IMP, O.mobj.readBytes));
        imp.writeInt32LE(n * 65536 + 7, O.mobj.x);
        imp.writeInt32LE(1 + (n % 60), O.mobj.health);
        /* the map halves every other one's health: a field near the object's end */
        imp.writeInt32LE(n % 2 === 0 ? 65536 : 32768, O.mobj.spawnHealth);
        linkThing(mem, crowdAt(n), n + 1 < count ? crowdAt(n + 1) : IMP);
    }
    linkThing(mem, HEAD, crowdAt(0));
}

/** Makes `next` what follows a thing (or the list's HEAD). */
export function linkThing(mem: FakeMemory, at: bigint, next: bigint): void {
    mem.at(at + BigInt(O.thinker.next), 8).writeBigUInt64LE(next);
}

/** Makes the level's Imp another kind of monster, with what it has left and began with. */
export function setMonster(mem: FakeMemory, type: number, left: number, full: number): void {
    const info = mem.at(INFO_IMP, O.mobjinfo.readBytes);
    info.writeInt32LE(type, O.mobjinfo.doomednum);
    info.writeInt32LE(full, O.mobjinfo.spawnhealth);
    mem.at(IMP + BigInt(O.mobj.health), 4).writeInt32LE(left);
    setMonsterState(mem, 0);
}

/** Puts it in a state: 0 and 1 are the two it waits in, 2 and 3 a chase. */
export function setMonsterState(mem: FakeMemory, state: number): void {
    mem.at(IMP + BigInt(O.mobj.state), 8).writeBigUInt64LE(
        STATES + BigInt(state * O.state.sizeof),
    );
}

/** The share of its kind's health the map gives it, as the engine keeps it (16.16). */
export function setMonsterShare(mem: FakeMemory, share: number): void {
    mem.at(IMP + BigInt(O.mobj.spawnHealth), 4).writeInt32LE(share);
}
