/*
 * Which one-time switches of the level have been used (DOOM-25), for the Map's switch pins. The
 * engine clears a one-time line's special as it is used, but the front side keeps the one the
 * level was loaded with: the two together say which lines are spent, also when the level was
 * first seen part way through, and after a restart or a loaded save.
 */
import type { Bytes } from '@gameslate/sdk';
import { switchUsedFlag } from './guide-flags.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { isOneTimeSwitch } from './tools/specials.js';

/** What the reader needs from the game's memory (source.ts provides it). */
export interface LineMemory {
    ptr(name: 'lines' | 'sides'): bigint | null;
    i32(name: 'numlines' | 'numsides'): number;
    bytes(addr: bigint, length: number): Bytes;
}

const SPECIAL_BYTES = 2;

/* a table of the level's, read whole: null before the level has one */
function readTable(
    mem: LineMemory,
    table: { base: 'lines' | 'sides'; count: 'numlines' | 'numsides'; rowBytes: number },
): Bytes | null {
    const base = mem.ptr(table.base);
    const count = mem.i32(table.count);
    return base === null || count <= 0 ? null : mem.bytes(base, count * table.rowBytes);
}

/**
 * The level's one-time switches, used or not, by linedef index. A plain line that shares the
 * front side of a used one is listed too: the Map has no pin for it. A used one whose front side a
 * later line of another special shares is left out: the side keeps the later line's.
 */
export function findOneTimeSwitches(mem: LineMemory): number[] {
    const lines = readTable(mem, { base: 'lines', count: 'numlines', rowBytes: O.line.sizeof });
    const sides = readTable(mem, { base: 'sides', count: 'numsides', rowBytes: O.side.sizeof });
    if (!lines || !sides) return [];
    const sideCount = sides.length / O.side.sizeof;
    const loadedWith = (side: number) =>
        side >= 0 && side < sideCount
            ? sides.readInt32LE(side * O.side.sizeof + O.side.special)
            : 0;
    return Array.from({ length: lines.length / O.line.sizeof }, (_, i) => i).filter(i => {
        const special = lines.readUInt16LE(i * O.line.sizeof + O.line.special);
        return isOneTimeSwitch(
            special || loadedWith(lines.readInt32LE(i * O.line.sizeof + O.line.frontSide)),
        );
    });
}

/** A one-time switch by its linedef index: used, or not. */
export interface SwitchState {
    line: number;
    used: boolean;
}

/** Whether each of these lines has been used. */
export function readSwitches(mem: LineMemory, switches: Iterable<number>): SwitchState[] {
    const base = mem.ptr('lines');
    if (base === null) return [];
    return [...switches].map(line => {
        const at = base + BigInt(line * O.line.sizeof + O.line.special);
        return { line, used: mem.bytes(at, SPECIAL_BYTES).readUInt16LE(0) === 0 };
    });
}

/** The flags the Map's switch pins tick from. */
export const switchFlags = (
    mapId: string,
    switches: readonly SwitchState[],
): Record<string, boolean> =>
    Object.fromEntries(switches.map(s => [switchUsedFlag(mapId, s.line), s.used]));
