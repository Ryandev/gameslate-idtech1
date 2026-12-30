/*
 * The inventory's pictures (DOOM-08) from the player's IWADs, on their PC: each sprite
 * DOOM_ICON_SPRITES names, scaled up by whole pixels. Nothing here is committed
 * (data-licensing.md). Only IWADs are read, so a campaign's PWAD that redraws a pickup doesn't
 * change the game-wide picture.
 */
import type { AssetOutput } from '@mabelguide/sdk';
import { DOOM_ICON_SPRITES, OPTIONAL_ICONS, type DoomIconId } from '../icons.js';
import { findSprite, type Rgba } from './textures.js';
import type { Wad } from './wad.js';
import type { GameNames } from '../names.js';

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

/** What the pictures can't be built from these IWADs: a note for the asset list, naming the
 * weapon as `names` does, or none. */
export function iconNotes(iwads: readonly Wad[], names: GameNames): string[] {
    if (iwads.length === 0) return ["no IWAD in these files: the inventory's pictures need one"];
    const has = (name: string) => iwads.some(w => w.lumps.some(l => l.name === name));
    return [...OPTIONAL_ICONS].flatMap(([id, note]) =>
        has(DOOM_ICON_SPRITES[id]) ? [] : [note(names)],
    );
}

/**
 * Every picture the catalogue names, as images the core writes to `icons/<id>.png`. Throws on a
 * sprite no IWAD has, but those some IWADs lack (OPTIONAL_ICONS, DOOM-09). PNG (no
 * encoding), like the textures atlases: the core takes one image format per game and keeps it
 * across runs, and the app asks for each picture in it (#9).
 */
export function buildIcons(iwads: readonly Wad[]): AssetOutput[] {
    return ICON_IDS.flatMap((id): AssetOutput[] => {
        const sprite = DOOM_ICON_SPRITES[id];
        const img = spriteIn(iwads, sprite);
        if (!img) {
            if (OPTIONAL_ICONS.has(id)) return [];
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
                width: icon.width,
                height: icon.height,
                pixels: icon.pixels,
            },
        ];
    });
}
