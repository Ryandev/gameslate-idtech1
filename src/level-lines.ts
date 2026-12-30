/*
 * The level's lines as dsda-doom holds them, for what the player has set off (switches-live.ts,
 * doors-live.ts). The engine clears a one-time line's special as it is used, but the front side
 * keeps the one the level was loaded with.
 */
import type { Bytes } from '@mabelguide/sdk';
import { DSDA_0_30_1 as O } from './offsets.js';

/** What the readers need from the game's memory (source.ts provides it). */
export interface LineMemory {
    ptr(name: 'lines' | 'sides' | 'sectors'): bigint | null;
    i32(name: 'numlines' | 'numsides' | 'numsectors'): number;
    bytes(addr: bigint, length: number): Bytes;
}

export interface LevelLine {
    index: number;
    /** what the line was loaded as. A used line whose front side a later line of another special
     * shares has the later line's. */
    special: number;
    tag: number;
    /** the sector behind it; undefined for a one-sided line */
    backSector: number | undefined;
}

/** A table of the level's, read whole: null before the level has one. */
export function readTable(
    mem: LineMemory,
    table: {
        base: 'lines' | 'sides' | 'sectors';
        count: 'numlines' | 'numsides' | 'numsectors';
        rowBytes: number;
    },
): { base: bigint; count: number; bytes: Bytes } | null {
    const base = mem.ptr(table.base);
    const count = mem.i32(table.count);
    return base === null || count <= 0
        ? null
        : { base, count, bytes: mem.bytes(base, count * table.rowBytes) };
}

/** Every line of the level; none before it has them. */
export function readLevelLines(mem: LineMemory): LevelLine[] {
    const lines = readTable(mem, { base: 'lines', count: 'numlines', rowBytes: O.line.sizeof });
    const sides = readTable(mem, { base: 'sides', count: 'numsides', rowBytes: O.side.sizeof });
    const sectors = mem.ptr('sectors');
    if (!lines || !sides || sectors === null) return [];
    const isSide = (side: number) => side >= 0 && side < sides.count;
    const loadedWith = (side: number) =>
        isSide(side) ? sides.bytes.readInt32LE(side * O.side.sizeof + O.side.special) : 0;
    const sectorOf = (side: number) =>
        isSide(side)
            ? Number(
                  (sides.bytes.readBigUInt64LE(side * O.side.sizeof + O.side.sector) - sectors) /
                      BigInt(O.sector.sizeof),
              )
            : undefined;
    return Array.from({ length: lines.count }, (_, index) => {
        const at = index * O.line.sizeof;
        return {
            index,
            special:
                lines.bytes.readUInt16LE(at + O.line.special) ||
                loadedWith(lines.bytes.readInt32LE(at + O.line.frontSide)),
            tag: lines.bytes.readInt32LE(at + O.line.tag),
            backSector: sectorOf(lines.bytes.readInt32LE(at + O.line.backSide)),
        };
    });
}
