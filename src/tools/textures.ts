/*
 * Doom graphics from the player's WADs → RGBA images (doomwiki.org: PLAYPAL, Flat, Picture format,
 * TEXTURE1/TEXTURE2, PNAMES). Later WADs override earlier ones, as in the engine. Local tier only:
 * the images come from the player's files and never leave the PC.
 */
import type { Bytes } from '@mabelguide/sdk';
import type { Wad } from './wad.js';

export interface Rgba {
    width: number;
    height: number;
    /** width × height × 4 bytes, row-major; alpha 0 where a patch has no pixel */
    pixels: Uint8Array;
}

const PALETTE_BYTES = 768;
const FLAT_SIZE = 64;
const FLAT_BYTES = FLAT_SIZE * FLAT_SIZE;
const NAME_BYTES = 8;
const MAPTEXTURE_HEADER_BYTES = 22;
const MAPPATCH_BYTES = 10;
const POST_END = 0xff;

const lumpName = (b: Uint8Array, off: number): string => {
    let s = '';
    for (let i = 0; i < NAME_BYTES; i++) {
        const c = b[off + i] ?? 0;
        if (c === 0) break;
        s += String.fromCharCode(c);
    }
    return s.toUpperCase();
};

/** The last lump with this name across the WADs (later WADs win), unread. */
function lastLumpEntry(wads: readonly Wad[], name: string): Wad['lumps'][number] | undefined {
    let found: Wad['lumps'][number] | undefined;
    for (const wad of wads) for (const l of wad.lumps) if (l.name === name) found = l;
    return found;
}

function lastLump(wads: readonly Wad[], name: string): Bytes | undefined {
    return lastLumpEntry(wads, name)?.data;
}

/** Lumps between a start and end marker (`F_START`…`F_END`, also `FF_`/`P_`/`PP_` variants). */
function lumpsBetween(
    wads: readonly Wad[],
    starts: string[],
    ends: string[],
): Map<string, Wad['lumps'][number]> {
    const out = new Map<string, Wad['lumps'][number]>();
    for (const wad of wads) {
        let inside = false;
        for (const l of wad.lumps) {
            if (starts.includes(l.name)) inside = true;
            else if (ends.includes(l.name)) inside = false;
            else if (inside && l.size > 0) out.set(l.name, l);
        }
    }
    return out;
}

function paletteOf(wads: readonly Wad[]): Uint8Array {
    const playpal = lastLump(wads, 'PLAYPAL');
    if (!playpal || playpal.length < PALETTE_BYTES) throw new Error('no PLAYPAL in these WADs');
    return playpal.data.subarray(0, PALETTE_BYTES);
}

/** Writes palette colours into an image: `paint(x, y, index)`, ignoring pixels outside it. */
function painter(img: Rgba, palette: Uint8Array): (x: number, y: number, index: number) => void {
    return (x, y, index) => {
        if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
        const o = (y * img.width + x) * 4;
        img.pixels[o] = palette[index * 3] ?? 0;
        img.pixels[o + 1] = palette[index * 3 + 1] ?? 0;
        img.pixels[o + 2] = palette[index * 3 + 2] ?? 0;
        img.pixels[o + 3] = 255;
    };
}

function decodeFlat(lump: Bytes, palette: Uint8Array): Rgba {
    const data = lump.data;
    const img: Rgba = {
        width: FLAT_SIZE,
        height: FLAT_SIZE,
        pixels: new Uint8Array(FLAT_BYTES * 4),
    };
    const paint = painter(img, palette);
    for (let i = 0; i < FLAT_BYTES; i++) {
        paint(i % FLAT_SIZE, Math.floor(i / FLAT_SIZE), data[i] ?? 0);
    }
    return img;
}

/* One picture column: posts of (topdelta, length, pad, pixels…, pad) until 0xFF. Tall patches
 * (DeePsea) restart topdelta counting: a delta not above the last one is relative to it. */
function drawColumn(
    data: Uint8Array,
    start: number,
    draw: (row: number, index: number) => void,
): void {
    let off = start;
    let top = -1;
    while (off < data.length && data[off] !== POST_END) {
        const delta = data[off] ?? 0;
        top = delta <= top ? top + delta : delta;
        const length = data[off + 1] ?? 0;
        for (let i = 0; i < length; i++) draw(top + i, data[off + 3 + i] ?? 0);
        off += length + 4;
    }
}

/** Draws a picture-format patch onto `img` with its top-left at (ox, oy). */
function drawPatch(
    paint: (x: number, y: number, index: number) => void,
    patch: Bytes,
    origin: { x: number; y: number },
): void {
    if (patch.length < 8) return;
    const width = patch.readInt16LE(0);
    for (let col = 0; col < width; col++) {
        const colOff = patch.readUInt32LE(8 + col * 4);
        if (colOff >= patch.length) continue;
        drawColumn(patch.data, colOff, (row, index) =>
            paint(origin.x + col, origin.y + row, index),
        );
    }
}

interface TextureDef {
    width: number;
    height: number;
    patches: Array<{ x: number; y: number; patch: number }>;
}

function readTextureDefs(lump: Bytes | undefined, out: Map<string, TextureDef>): void {
    if (!lump || lump.length < 4) return;
    const count = lump.readInt32LE(0);
    for (let i = 0; i < count; i++) {
        const off = lump.readInt32LE(4 + i * 4);
        if (off + MAPTEXTURE_HEADER_BYTES > lump.length) continue;
        const patchCount = lump.readInt16LE(off + 20);
        const patches = Array.from({ length: patchCount }, (_, p) => {
            const at = off + MAPTEXTURE_HEADER_BYTES + p * MAPPATCH_BYTES;
            return {
                x: lump.readInt16LE(at),
                y: lump.readInt16LE(at + 2),
                patch: lump.readInt16LE(at + 4),
            };
        });
        out.set(lumpName(lump.data, off), {
            width: lump.readInt16LE(off + 12),
            height: lump.readInt16LE(off + 14),
            patches,
        });
    }
}

function patchNames(wads: readonly Wad[]): string[] {
    const pnames = lastLump(wads, 'PNAMES');
    if (!pnames || pnames.length < 4) return [];
    const count = pnames.readInt32LE(0);
    return Array.from({ length: count }, (_, i) => lumpName(pnames.data, 4 + i * NAME_BYTES));
}

/** Wall textures and flats from a WAD set, decoded to RGBA on first use. */
export class DoomGraphics {
    private readonly palette: Uint8Array;
    private readonly flats: Map<string, Wad['lumps'][number]>;
    private readonly textures = new Map<string, TextureDef>();
    private readonly patchLumps: Array<Wad['lumps'][number] | undefined>;
    private readonly cache = new Map<string, Rgba | null>();

    constructor(wads: readonly Wad[]) {
        this.palette = paletteOf(wads);
        this.flats = lumpsBetween(wads, ['F_START', 'FF_START'], ['F_END', 'FF_END']);
        readTextureDefs(lastLump(wads, 'TEXTURE1'), this.textures);
        readTextureDefs(lastLump(wads, 'TEXTURE2'), this.textures);
        const patches = lumpsBetween(wads, ['P_START', 'PP_START'], ['P_END', 'PP_END']);
        this.patchLumps = patchNames(wads).map(n => patches.get(n) ?? lastLumpEntry(wads, n));
    }

    /** A flat (floor/ceiling texture) by name, or null if the WADs don't have it. */
    flat(name: string): Rgba | null {
        return this.cached(`F:${name}`, () => {
            const data = this.flats.get(name.toUpperCase())?.data;
            return data && data.length >= FLAT_BYTES ? decodeFlat(data, this.palette) : null;
        });
    }

    /** A wall texture composed from its patches, or null ("-" or unknown). */
    texture(name: string): Rgba | null {
        return this.cached(`T:${name}`, () => {
            const def = this.textures.get(name.toUpperCase());
            if (!def || def.width <= 0 || def.height <= 0) return null;
            const img: Rgba = {
                width: def.width,
                height: def.height,
                pixels: new Uint8Array(def.width * def.height * 4),
            };
            const paint = painter(img, this.palette);
            for (const p of def.patches) {
                const lump = this.patchLumps[p.patch];
                if (lump) drawPatch(paint, lump.data, p);
            }
            return img;
        });
    }

    private cached(key: string, make: () => Rgba | null): Rgba | null {
        if (!this.cache.has(key)) this.cache.set(key, make());
        return this.cache.get(key) ?? null;
    }
}

/** A picture lump by name (the status bar's, a letter), and how far left and up of its place the
 * engine draws it; null when these WADs lack it. */
export function findPicture(
    wads: readonly Wad[],
    name: string,
): { img: Rgba; left: number; top: number } | null {
    const lump = lastLump(wads, name);
    if (!lump || lump.length < 8) return null;
    const [width, height] = [lump.readInt16LE(0), lump.readInt16LE(2)];
    if (width <= 0 || height <= 0) return null;
    const img: Rgba = { width, height, pixels: new Uint8Array(width * height * 4) };
    drawPatch(painter(img, paletteOf(wads)), lump, { x: 0, y: 0 });
    return { img, left: lump.readInt16LE(4), top: lump.readInt16LE(6) };
}

/**
 * A sprite (a picture between `S_START` and `S_END`) from these WADs at its own size, or null
 * when they don't have it. Its offsets are left out: an icon is the picture alone.
 */
export function findSprite(wads: readonly Wad[], name: string): Rgba | null {
    const lump = lumpsBetween(wads, ['S_START', 'SS_START'], ['S_END', 'SS_END']).get(name);
    if (!lump || lump.size < 8) return null;
    const width = lump.data.readInt16LE(0);
    const height = lump.data.readInt16LE(2);
    if (width <= 0 || height <= 0) throw new Error(`sprite ${name} is ${width} × ${height}`);
    const img: Rgba = { width, height, pixels: new Uint8Array(width * height * 4) };
    drawPatch(painter(img, paletteOf(wads)), lump.data, { x: 0, y: 0 });
    return img;
}

/* a sprite lump's name: four letters, then a frame and its rotation, then maybe a second pair
 * the engine draws mirrored (`SKELA1D1`, `SARGA2A8`) */
const SPRITE_PREFIX_CHARS = 4;
const SECOND_PAIR_AT = 6;
const FRONT_ROTATIONS = ['1', '0'];

/**
 * A thing's first frame (A) seen from the front (rotation 1, or 0 for a sprite drawn the same
 * from every side), from these WADs (later WADs win, as in the engine), or null when none has
 * it. A frame found only as a lump's second, mirrored pair is drawn mirrored, as the engine does.
 */
export function findFrontFrame(wads: readonly Wad[], sprite: string): Rgba | null {
    const names = [...lumpsBetween(wads, ['S_START', 'SS_START'], ['S_END', 'SS_END']).keys()];
    const own = (name: string) =>
        name.startsWith(sprite) && name.length >= SPRITE_PREFIX_CHARS + 2;
    for (const rotation of FRONT_ROTATIONS) {
        const pair = `A${rotation}`;
        const first = names.find(n => own(n) && n.slice(SPRITE_PREFIX_CHARS, SECOND_PAIR_AT) === pair);
        if (first) return findSprite(wads, first);
        const second = names.find(n => own(n) && n.slice(SECOND_PAIR_AT) === pair);
        const img = second ? findSprite(wads, second) : null;
        if (img) return mirrored(img);
    }
    return null;
}

function mirrored(img: Rgba): Rgba {
    const pixels = new Uint8Array(img.pixels.length);
    for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
            const from = (y * img.width + x) * 4;
            pixels.set(img.pixels.subarray(from, from + 4), (y * img.width + img.width - 1 - x) * 4);
        }
    }
    return { width: img.width, height: img.height, pixels };
}
