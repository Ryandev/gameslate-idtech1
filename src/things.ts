import type { Bytes, EnemyActor } from '@gameslate/sdk';
import type { KeyColourName } from './guide-flags.js';
import { DSDA_0_30_1 as O } from './offsets.js';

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
    /** where the map placed it (0,0,0 for things spawned during play, e.g. dropped ammo) */
    spawn: { x: number; y: number; type: number };
}

/** What the reader needs from the game's memory (source.ts provides it). */
export interface ThingMemory {
    addr(name: 'thinkerclasscap' | 'P_MobjThinker'): bigint;
    bytes(addr: bigint, length: number): Bytes;
}

function readThing(
    mem: ThingMemory,
    addr: bigint,
    doomednumOf: (info: bigint) => number,
): RawThing {
    const b = mem.bytes(addr, O.mobj.readBytes);
    return {
        addr,
        x: b.readInt32LE(O.mobj.x),
        y: b.readInt32LE(O.mobj.y),
        z: b.readInt32LE(O.mobj.z),
        angle: b.readUInt32LE(O.mobj.angle),
        doomednum: doomednumOf(b.readBigUInt64LE(O.mobj.info)),
        flags: b.readBigUInt64LE(O.mobj.flags),
        health: b.readInt32LE(O.mobj.health),
        spawn: {
            x: b.readInt32LE(O.mobj.spawnX) / FIXED_ONE,
            y: b.readInt32LE(O.mobj.spawnY) / FIXED_ONE,
            type: b.readInt16LE(O.mobj.spawnType),
        },
    };
}

/** Every map object on the all-thinkers list (others, e.g. moving floors, are skipped). */
export function readThings(mem: ThingMemory): RawThing[] {
    const head = mem.addr('thinkerclasscap') + BigInt(O.thinker.classAll * O.thinker.sizeof);
    const mobjThinker = mem.addr('P_MobjThinker');
    const infoCache = new Map<bigint, number>();
    const doomednumOf = (info: bigint): number => {
        let n = infoCache.get(info);
        if (n === undefined) {
            n = info === 0n ? -1 : mem.bytes(info + BigInt(O.mobjinfo.doomednum), 4).readInt32LE(0);
            infoCache.set(info, n);
        }
        return n;
    };
    const things: RawThing[] = [];
    let cur = mem.bytes(head + BigInt(O.thinker.next), 8).readBigUInt64LE(0);
    for (let i = 0; cur !== head && cur !== 0n && i < MAX_THINGS; i++) {
        const t = mem.bytes(cur, O.thinker.function + 8);
        if (t.readBigUInt64LE(O.thinker.function) === mobjThinker) {
            things.push(readThing(mem, cur, doomednumOf));
        }
        cur = t.readBigUInt64LE(O.thinker.next);
    }
    return things;
}

/** The flag that says an item placed at (x, y) of this type is still there (map pins use it). */
export const itemPresentFlag = (x: number, y: number, type: number): string =>
    `item_${x}_${y}_${type}`;

const MONSTER_LABELS = new Map<number, string>([
    [3004, 'Zombieman'],
    [9, 'Shotgun Guy'],
    [65, 'Heavy Weapon Dude'],
    [3001, 'Imp'],
    [3002, 'Demon'],
    [58, 'Spectre'],
    [3006, 'Lost Soul'],
    [3005, 'Cacodemon'],
    [69, 'Hell Knight'],
    [3003, 'Baron of Hell'],
    [68, 'Arachnotron'],
    [71, 'Pain Elemental'],
    [66, 'Revenant'],
    [67, 'Mancubus'],
    [64, 'Arch-vile'],
    [7, 'Spider Mastermind'],
    [16, 'Cyberdemon'],
    [84, 'Wolfenstein SS'],
    [72, 'Commander Keen'],
]);

const isAliveMonster = (t: RawThing) =>
    (t.flags & O.mf.countKill) !== 0n && (t.flags & O.mf.corpse) === 0n && t.health > 0;

const isPlacedItem = (t: RawThing) => (t.flags & O.mf.special) !== 0n && t.spawn.type > 0;

/** Monsters still alive, as live markers (world axes: x, height, y; Doom angles anticlockwise from east). */
export function liveEnemies(things: readonly RawThing[]): EnemyActor[] {
    return things.filter(isAliveMonster).map(t => ({
        id: `mobj_${t.addr.toString(16)}`,
        label: MONSTER_LABELS.get(t.doomednum) ?? 'Monster',
        x: t.x / FIXED_ONE,
        y: t.z / FIXED_ONE,
        z: t.y / FIXED_ONE,
        /* the same convention as the player's heading (the map layer turns it to screen space) */
        headingDeg: (t.angle / ANGLE_FULL) * 360,
    }));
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
