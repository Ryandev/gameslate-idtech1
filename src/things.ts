import type { Bytes, EnemyActor } from '@gameslate/sdk';
import type { KeyColourName } from './guide-flags.js';
import { findMonster, isBossOn, monsterName } from './monsters.js';
import type { GameNames } from './names.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { ReadFailed } from './pages.js';

/*
 * The level's live map objects (dsda-doom's thinker list): monsters still alive become live enemy
 * markers, and the pickups still lying around tell which item pins have been collected.
 */

/* A corrupt or mid-update list must not spin the poll: Doom maps rarely exceed a few thousand. */
const MAX_THINGS = 8192;
const FIXED_ONE = 65536;
const ANGLE_FULL = 2 ** 32;

export interface RawThing {
    /** the mobj's address: a stable id while it exists */
    addr: bigint;
    x: number;
    y: number;
    z: number;
    angle: number;
    doomednum: number;
    flags: bigint;
    health: number;
    /** the health it began with; null when it can't be told */
    fullHealth: number | null;
    /** it has noticed someone, and is after them; null when it isn't read (only a boss's is) */
    awake: boolean | null;
    /** where the map placed it (0,0,0 for things spawned during play, e.g. dropped ammo) */
    spawn: { x: number; y: number; type: number };
}

/** What the reader needs from the game's memory (source.ts provides it). */
export interface ThingMemory {
    addr(name: 'thinkerclasscap' | 'P_MobjThinker' | 'states'): bigint;
    bytes(addr: bigint, length: number): Bytes;
}

/** What the engine's table says of a kind of thing. */
interface ThingInfo {
    doomednum: number;
    spawnState: number;
    spawnHealth: number;
}

const NO_INFO: ThingInfo = { doomednum: -1, spawnState: 0, spawnHealth: 0 };

function readInfo(mem: ThingMemory, info: bigint): ThingInfo {
    const b = mem.bytes(info, O.mobjinfo.readBytes);
    return {
        doomednum: b.readInt32LE(O.mobjinfo.doomednum),
        spawnState: b.readInt32LE(O.mobjinfo.spawnstate),
        spawnHealth: b.readInt32LE(O.mobjinfo.spawnhealth),
    };
}

/*
 * A monster waits in a state that runs A_Look, the one it spawns in, and goes back to it when
 * whoever it was after is gone: a state that runs anything else means it's awake.
 */
function isAwake(mem: ThingMemory, state: bigint, spawnState: number): boolean {
    const states = mem.bytes(mem.addr('states'), 8).readBigUInt64LE(0);
    const actionOf = (at: bigint) =>
        mem.bytes(at + BigInt(O.state.action), 8).readBigUInt64LE(0);
    return actionOf(state) !== actionOf(states + BigInt(spawnState * O.state.sizeof));
}

/* a map's own share of its health: whole, or none given (spawned in play) */
const isWholeShare = (share: number) => share === FIXED_ONE || share === 0;

function readThing(
    mem: ThingMemory,
    addr: bigint,
    infoOf: (info: bigint) => ThingInfo,
): RawThing {
    const b = mem.bytes(addr, O.mobj.readBytes);
    const info = infoOf(b.readBigUInt64LE(O.mobj.info));
    const isStock = isWholeShare(b.readInt32LE(O.mobj.spawnHealth));
    return {
        addr,
        x: b.readInt32LE(O.mobj.x),
        y: b.readInt32LE(O.mobj.y),
        z: b.readInt32LE(O.mobj.z),
        angle: b.readUInt32LE(O.mobj.angle),
        doomednum: info.doomednum,
        flags: b.readBigUInt64LE(O.mobj.flags),
        health: b.readInt32LE(O.mobj.health),
        fullHealth: isStock ? info.spawnHealth : null,
        awake: findMonster(info.doomednum)?.boss
            ? isAwake(mem, b.readBigUInt64LE(O.mobj.state), info.spawnState)
            : null,
        spawn: {
            x: b.readInt32LE(O.mobj.spawnX) / FIXED_ONE,
            y: b.readInt32LE(O.mobj.spawnY) / FIXED_ONE,
            type: b.readInt16LE(O.mobj.spawnType),
        },
    };
}

/**
 * Every map object on the all-thinkers list (others, e.g. moving floors, are skipped). The list
 * runs in a ring from its head back to it: one that comes back to an object before its head was
 * caught mid-change, and the sample is dropped, as it is when a link leads nowhere (0 can't be read).
 */
export function readThings(mem: ThingMemory): RawThing[] {
    const head = mem.addr('thinkerclasscap') + BigInt(O.thinker.classAll * O.thinker.sizeof);
    const mobjThinker = mem.addr('P_MobjThinker');
    const infoCache = new Map<bigint, ThingInfo>();
    const infoOf = (at: bigint): ThingInfo => {
        let info = infoCache.get(at);
        if (info === undefined) {
            info = at === 0n ? NO_INFO : readInfo(mem, at);
            infoCache.set(at, info);
        }
        return info;
    };
    const things: RawThing[] = [];
    let cur = mem.bytes(head + BigInt(O.thinker.next), 8).readBigUInt64LE(0);
    const passed = new Set<bigint>();
    while (cur !== head && passed.size < MAX_THINGS) {
        if (passed.has(cur)) throw new ReadFailed('the thinker list is torn');
        passed.add(cur);
        const t = mem.bytes(cur, O.thinker.function + 8);
        if (t.readBigUInt64LE(O.thinker.function) === mobjThinker) {
            things.push(readThing(mem, cur, infoOf));
        }
        cur = t.readBigUInt64LE(O.thinker.next);
    }
    return things;
}

/** The flag that says an item placed at (x, y) of this type is still there (map pins use it). */
export const itemPresentFlag = (x: number, y: number, type: number): string =>
    `item_${x}_${y}_${type}`;

const isAliveMonster = (t: RawThing) =>
    (t.flags & O.mf.countKill) !== 0n && (t.flags & O.mf.corpse) === 0n && t.health > 0;

const isPlacedItem = (t: RawThing) => (t.flags & O.mf.special) !== 0n && t.spawn.type > 0;

/* a type no table names, or one this game names nothing (Freedoom's secret-level guests) */
const UNNAMED_MONSTER = 'Monster';

/* the most bosses with a bar at once, each a row over the Map: some levels hold a dozen */
const MAX_BOSS_BARS = 3;

type Place = Pick<RawThing, 'x' | 'y'>;

/** The bosses after someone on this level, the nearest the player first, as many as get a bar. */
function bossesInFight(
    alive: readonly RawThing[],
    level: string,
    player: Place | null,
): ReadonlySet<RawThing> {
    const from = player ?? { x: 0, y: 0 };
    const distance = (t: RawThing) => Math.hypot(t.x - from.x, t.y - from.y);
    const awake = alive.filter(t => {
        const monster = findMonster(t.doomednum);
        return monster !== undefined && t.awake === true && isBossOn(monster, level) && !isFriend(t);
    });
    return new Set(awake.sort((a, b) => distance(a) - distance(b)).slice(0, MAX_BOSS_BARS));
}

/* one on the player's side (a PWAD's) gets no bar */
const isFriend = (t: RawThing) => (t.flags & O.mf.friend) !== 0n;

const healthOf = (t: RawThing): Pick<EnemyActor, 'health'> =>
    isFriend(t)
        ? {}
        : { health: { left: t.health, ...(t.fullHealth !== null && t.fullHealth > 0 ? { full: t.fullHealth } : {}) } };

/**
 * Monsters still alive, as live markers named as this game names them (monsters.ts), so a dot's
 * card finds its Ref facts (world axes: x, height, y; Doom angles anticlockwise from east),
 * each with its health, and the bosses in a fight marked (DOOM-33).
 */
export function liveEnemies(
    things: readonly RawThing[],
    names: GameNames,
    { level, player }: { level: string; player: Place | null },
): EnemyActor[] {
    const alive = things.filter(isAliveMonster);
    const bosses = bossesInFight(alive, level, player);
    return alive.map(t => {
        const monster = findMonster(t.doomednum);
        return {
            id: `mobj_${t.addr.toString(16)}`,
            label: (monster && monsterName(monster, names)) ?? UNNAMED_MONSTER,
            x: t.x / FIXED_ONE,
            y: t.z / FIXED_ONE,
            z: t.y / FIXED_ONE,
            /* the same convention as the player's heading (the map layer turns it to screen space) */
            headingDeg: (t.angle / ANGLE_FULL) * 360,
            ...healthOf(t),
            ...(bosses.has(t) ? { boss: true as const } : {}),
        };
    });
}

/** The present-flags of placed items still lying in the level. */
export function presentItems(things: readonly RawThing[]): string[] {
    return things
        .filter(isPlacedItem)
        .map(t => itemPresentFlag(t.spawn.x, t.spawn.y, t.spawn.type));
}

/* The keys' THINGS types (doomwiki.org/wiki/Thing_types): a keycard and a skull key per colour,
 * by their inventory id (decode.ts's DOOM_KEY_IDS) */
export const KEY_THINGS: ReadonlyMap<number, { id: string; colour: KeyColourName }> = new Map([
    [5, { id: 'blue_keycard', colour: 'blue' }],
    [6, { id: 'yellow_keycard', colour: 'yellow' }],
    [13, { id: 'red_keycard', colour: 'red' }],
    [40, { id: 'blue_skull', colour: 'blue' }],
    [39, { id: 'yellow_skull', colour: 'yellow' }],
    [38, { id: 'red_skull', colour: 'red' }],
]);

/** The colours of the keys the map placed that still lie in the level. */
export function lyingKeyColours(things: readonly RawThing[]): Set<KeyColourName> {
    return new Set(
        things.filter(isPlacedItem).flatMap(t => {
            const key = KEY_THINGS.get(t.spawn.type);
            return key ? [key.colour] : [];
        }),
    );
}

/**
 * Item flags for the pins: true while an item is there, false once an item seen this level is
 * gone. An item never seen (taken before GameSlate attached) stays unknown, not "collected".
 */
export function itemFlags(
    seen: ReadonlySet<string>,
    present: readonly string[],
): Record<string, boolean> {
    const here = new Set(present);
    return Object.fromEntries([...seen].map(key => [key, here.has(key)]));
}
