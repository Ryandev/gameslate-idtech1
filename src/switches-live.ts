/*
 * Which one-time switches of the level have been used (DOOM-25), for the Map's switch pins. The
 * engine clears a one-time line's special as it is used, but the front side keeps the one the
 * level was loaded with: the two together say which lines are spent, also when the level was
 * first seen part way through, and after a restart or a loaded save.
 */
import { switchUsedFlag } from './guide-flags.js';
import type { LevelLine, LineMemory } from './level-lines.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { isOneTimeSwitch } from './tools/specials.js';

const SPECIAL_BYTES = 2;

/**
 * The level's one-time switches, used or not, by linedef index. A plain line that shares the
 * front side of a used one is listed too: the Map has no pin for it. A used one whose front side a
 * later line of another special shares is left out: the side keeps the later line's.
 */
export const findOneTimeSwitches = (lines: readonly LevelLine[]): number[] =>
    lines.filter(l => isOneTimeSwitch(l.special)).map(l => l.index);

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
