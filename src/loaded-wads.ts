/*
 * The WADs dsda-doom has loaded (DOOM-27), from its own list: right however it was started, by
 * `-iwad`, by a file dropped on it, or with an IWAD it found by itself.
 */
import type { Bytes } from '@mabelguide/sdk';
import { DSDA_0_30_1 as O } from './offsets.js';

/** What the reader needs from the game's memory (source.ts provides it). */
export interface WadMemory {
    ptr(name: 'wadfiles'): bigint | null;
    i32(name: 'numwadfiles'): number;
    bytes(addr: bigint, length: number): Bytes;
}

const NAME_CHUNK_BYTES = 64;
const PAGE_BYTES = 4096;
/* PATH_MAX: a longer name isn't one */
const NAME_MAX_BYTES = 4096;

/* bytes as UTF-8 text, as the command line and the player's file list have it (the core's sandbox has
 * no TextDecoder) */
function utf8Text(bytes: readonly number[]): string {
    const escaped = bytes.map(b => `%${b.toString(16).padStart(2, '0')}`).join('');
    try {
        return decodeURIComponent(escaped);
    } catch {
        /* Recovered: a name that isn't UTF-8 (Linux allows any bytes) is read a byte a letter */
        return bytes.map(b => String.fromCharCode(b)).join('');
    }
}

/* a C string, read a little at a time and never over the end of a page the string stops in; null
 * when it has no end (the list moved as it was read) */
function readName(mem: WadMemory, at: bigint): string | null {
    const chars: number[] = [];
    while (chars.length < NAME_MAX_BYTES) {
        const from = at + BigInt(chars.length);
        const toPageEnd = PAGE_BYTES - Number(from % BigInt(PAGE_BYTES));
        const chunk = mem.bytes(from, Math.min(NAME_CHUNK_BYTES, toPageEnd));
        for (let i = 0; i < chunk.length; i++) {
            const byte = chunk.readUInt8(i);
            if (byte === 0) return utf8Text(chars);
            chars.push(byte);
        }
    }
    return null;
}

/**
 * The IWAD, then the PWADs the player added, in the order the game loads them; without the port's
 * own WAD, what its autoload folders add, and a demo (.lmp), which the port lists as a PWAD too. Null
 * while the game hasn't found its IWAD yet.
 */
export function readLoadedWads(mem: WadMemory): string[] | null {
    const base = mem.ptr('wadfiles');
    const count = mem.i32('numwadfiles');
    if (base === null || count <= 0) return null;
    const table = mem.bytes(base, count * O.wadfile.sizeof);
    const named = (source: number) =>
        Array.from({ length: count }, (_, i) => i * O.wadfile.sizeof)
            .filter(at => table.readInt32LE(at + O.wadfile.source) === source)
            .map(at => readName(mem, table.readBigUInt64LE(at + O.wadfile.name)));
    const [iwad] = named(O.wadSource.iwad);
    const pwads = named(O.wadSource.pwad);
    const read = pwads.filter(name => name !== null);
    if (!iwad || read.length < pwads.length) return null;
    return [iwad, ...read.filter(name => /\.wad$/i.test(name))];
}
