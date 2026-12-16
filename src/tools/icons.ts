/*
 * The inventory's pictures (DOOM-08) from the player's IWADs, on their PC: each sprite
 * DOOM_ICON_SPRITES names, scaled up by whole pixels. Nothing here is committed
 * (data-licensing.md). Only IWADs are read, so a campaign's PWAD that redraws a pickup doesn't
 * change the game-wide picture.
 */
import type { AssetOutput } from '@gameslate/sdk';
import { DOOM2_ONLY_ICONS, DOOM_ICON_SPRITES, type DoomIconId } from '../icons.js';
import { findSprite, type Rgba } from './textures.js';
import type { Wad } from './wad.js';

export const ICON_ASSET = 'icons';
/* a sprite is drawn this many times as large, square pixels: the app would scale a small one
 * blurred */
const ICON_SCALE = 4;

const ICON_IDS = Object.keys(DOOM_ICON_SPRITES).filter(
    (id): id is DoomIconId => id in DOOM_ICON_SPRITES,
);

function scaleUp(img: Rgba, by: number): Rgba {
    const width = img.width * by;
    const height = img.height * by;
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = (Math.floor(y / by) * img.width + Math.floor(x / by)) * 4;
            pixels.set(img.pixels.subarray(from, from + 4), (y * width + x) * 4);
        }
    }
    return { width, height, pixels };
}

/** The first of the IWADs that has this sprite, its picture; null when none has it. */
function spriteIn(iwads: readonly Wad[], name: string): Rgba | null {
    for (const wad of iwads) {
        const img = findSprite([wad], name);
        if (img) return img;
    }
    return null;
}

/** What the pictures can't be built from these IWADs: a note for the asset list, or none. */
export function iconNotes(iwads: readonly Wad[]): string[] {
    if (iwads.length === 0) return ["no IWAD in these files: the inventory's pictures need one"];
    const has = (name: string) => iwads.some(w => w.lumps.some(l => l.name === name));
    const missing = [...DOOM2_ONLY_ICONS].filter(id => !has(DOOM_ICON_SPRITES[id]));
    return missing.map(
        id => `the ${id.replace('_', ' ')}'s picture needs Doom II's IWAD: its slot shows its name`,
    );
}

/**
 * Every picture the catalogue names, as images the core writes to `icons/<id>.webp`. Throws on a
 * sprite no IWAD has, but those only Doom II's carry (DOOM-09).
 */
export function buildIcons(iwads: readonly Wad[]): AssetOutput[] {
    return ICON_IDS.flatMap((id): AssetOutput[] => {
        const sprite = DOOM_ICON_SPRITES[id];
        const img = spriteIn(iwads, sprite);
        if (!img) {
            if (DOOM2_ONLY_ICONS.has(id)) return [];
            throw new Error(`no IWAD in these files has the sprite ${sprite} (${id})`);
        }
        if (!img.pixels.some((v, i) => i % 4 === 3 && v !== 0)) {
            throw new Error(`sprite ${sprite} (${id}) is empty`);
        }
        const icon = scaleUp(img, ICON_SCALE);
        return [
            {
                kind: 'image',
                id,
                purpose: 'icon',
                encoding: { format: 'webp', lossless: true },
                width: icon.width,
                height: icon.height,
                pixels: icon.pixels,
            },
        ];
    });
}
