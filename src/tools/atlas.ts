/*
 * Packs textures into one atlas image (shelf packing), each scaled down to at most MAX_TILE_PX so
 * a whole campaign's textures fit. The mesh samples a tile by its rect and repeats it by wrapping.
 */
import type { Rgba } from './textures.js';

export const ATLAS_WIDTH = 2048;
const MAX_TILE_PX = 64;
const PAD = 1;

export interface AtlasRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Nearest-neighbour downscale (Doom's pixel art stays crisp) to fit within `max` on each side. */
function fit(img: Rgba, max: number): Rgba {
    const scale = Math.min(1, max / img.width, max / img.height);
    if (scale === 1) return img;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const sx = Math.min(img.width - 1, Math.floor(x / scale));
            const sy = Math.min(img.height - 1, Math.floor(y / scale));
            pixels.set(
                img.pixels.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4),
                (y * width + x) * 4,
            );
        }
    }
    return { width, height, pixels };
}

/** Builds the atlas from named images; a name maps to its rect in atlas pixels. */
export function packAtlas(images: ReadonlyMap<string, Rgba>): {
    image: Rgba;
    rects: Map<string, AtlasRect>;
} {
    const tiles = [...images].map(([name, img]) => ({ name, img: fit(img, MAX_TILE_PX) }));
    tiles.sort((a, b) => b.img.height - a.img.height);
    const rects = new Map<string, AtlasRect>();
    let x = PAD;
    let y = PAD;
    let shelf = 0;
    for (const { name, img } of tiles) {
        if (x + img.width + PAD > ATLAS_WIDTH) {
            x = PAD;
            y += shelf + PAD;
            shelf = 0;
        }
        rects.set(name, { x, y, width: img.width, height: img.height });
        x += img.width + PAD;
        shelf = Math.max(shelf, img.height);
    }
    const height = Math.max(1, y + shelf + PAD);
    const pixels = new Uint8Array(ATLAS_WIDTH * height * 4);
    for (const { name, img } of tiles) {
        const r = rects.get(name);
        if (!r) continue;
        for (let row = 0; row < img.height; row++) {
            pixels.set(
                img.pixels.subarray(row * img.width * 4, (row + 1) * img.width * 4),
                ((r.y + row) * ATLAS_WIDTH + r.x) * 4,
            );
        }
    }
    return { image: { width: ATLAS_WIDTH, height, pixels }, rects };
}
