/* How a map looks: sidedef textures and offsets, sector flats and light (the floorplan ignores these). */
import type { Bytes } from '@mabelguide/sdk';
import type { WadMap } from './wad.js';

const SIDEDEF_BYTES = 30;
const SECTOR_BYTES = 26;
const NAME_BYTES = 8;

export interface SideLook {
    xOffset: number;
    yOffset: number;
    upper: string;
    lower: string;
    middle: string;
}

export interface SectorLook {
    floorFlat: string;
    ceilingFlat: string;
    /** 0–255 */
    light: number;
}

function name8(b: Bytes, off: number): string {
    const raw = b.subarray(off, off + NAME_BYTES);
    const nul = raw.indexOf(0);
    return raw
        .subarray(0, nul === -1 ? NAME_BYTES : nul)
        .toString('latin1')
        .toUpperCase();
}

function records<T>(
    map: WadMap,
    lump: string,
    size: number,
    read: (b: Bytes, o: number) => T,
): T[] {
    const b = map.lumps.get(lump)?.data;
    if (!b) throw new Error(`${map.name}: missing ${lump} lump`);
    return Array.from({ length: Math.floor(b.length / size) }, (_, i) => read(b, i * size));
}

export function parseSideLooks(map: WadMap): SideLook[] {
    /* x/y offset (i16), upper, lower, middle texture names (8 bytes each), sector */
    return records(map, 'SIDEDEFS', SIDEDEF_BYTES, (b, o) => ({
        xOffset: b.readInt16LE(o),
        yOffset: b.readInt16LE(o + 2),
        upper: name8(b, o + 4),
        lower: name8(b, o + 12),
        middle: name8(b, o + 20),
    }));
}

export function parseSectorLooks(map: WadMap): SectorLook[] {
    /* floor, ceiling (i16), floor and ceiling flat names, light (i16), special, tag */
    return records(map, 'SECTORS', SECTOR_BYTES, (b, o) => ({
        floorFlat: name8(b, o + 4),
        ceilingFlat: name8(b, o + 12),
        light: Math.max(0, Math.min(255, b.readInt16LE(o + 20))),
    }));
}

/** Doom's sky ceiling: walls under it aren't drawn, and it isn't a texture to pack. */
export const isSkyFlat = (name: string): boolean => name.startsWith('F_SKY');
