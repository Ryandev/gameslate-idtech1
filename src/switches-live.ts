/*
 * Which one-time switches of the level have been used (DOOM-25), for the Map's switch pins. The
 * engine clears a one-time line's special as it is used, so the line itself says whether it has
 * been: nothing here is remembered but which lines began as one-time switches.
 */
import type { Bytes } from '@gameslate/sdk';
import { switchUsedFlag } from './guide-flags.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { isOneTimeSwitch } from './tools/specials.js';

/** What the reader needs from the game's memory (source.ts provides it). */
export interface LineMemory {
    ptr(name: 'lines'): bigint | null;
    i32(name: 'numlines'): number;
    bytes(addr: bigint, length: number): Bytes;
}

const SPECIAL_BYTES = 2;

/** The level's one-time switches not used yet, by linedef index: its lines read whole, once. */
export function findUnusedSwitches(mem: LineMemory): number[] {
    const base = mem.ptr('lines');
    const count = mem.i32('numlines');
    if (base === null || count <= 0) return [];
    const lines = mem.bytes(base, count * O.line.sizeof);
    return Array.from({ length: count }, (_, i) => i).filter(i =>
        isOneTimeSwitch(lines.readUInt16LE(i * O.line.sizeof + O.line.special)),
    );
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
