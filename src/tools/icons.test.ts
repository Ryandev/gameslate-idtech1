import fs from 'node:fs';
import path from 'node:path';
import {
    slotItemIds,
    isValidAssetOutput,
    MIN_ICON_CONTRAST,
    slotIconContrast,
    type AssetOutput,
    type InputFile,
} from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from '../catalogue.js';
import { DOOM_ICON_SPRITES, OPTIONAL_ICONS } from '../icons.js';
import pack from '../pack.js';
import { doomAssetExtractor } from './assets.js';
import { buildIcons, ICON_ASSET } from './icons.js';
import { buildWad, pictureLump, spriteLumps, squareRoomLumps } from './synthetic-wad.js';
import { readWad } from './wad.js';

const SPRITES = Object.values(DOOM_ICON_SPRITES);
/* a palette whose colour n is (n, 2n, 3n): each test sprite's colour tells which it is */
const PALETTE = Buffer.from(
    Array.from({ length: 768 }, (_, i) => (Math.floor(i / 3) * ((i % 3) + 1)) & 0xff),
);

const iwad = (sprites: readonly string[]) =>
    buildWad([{ name: 'PLAYPAL', data: PALETTE }, ...spriteLumps(sprites)], 'IWAD');
const inputOf = (name: string, bytes: Uint8Array): InputFile => ({
    name,
    size: bytes.length,
    read: (o, l) => bytes.subarray(o, o + l),
});
const images = (out: readonly AssetOutput[]) => out.flatMap(o => (o.kind === 'image' ? [o] : []));

/* the mean WCAG luminance of every opaque pixel in the pictures */
function meanIconLuminance(icons: readonly AssetOutput[]): number {
    const lin = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    let sum = 0;
    let count = 0;
    for (const icon of images(icons)) {
        const px = icon.pixels;
        for (let i = 0; i + 3 < px.length; i += 4) {
            if ((px[i + 3] ?? 0) < 128) continue;
            sum +=
                0.2126 * lin(px[i] ?? 0) +
                0.7152 * lin(px[i + 1] ?? 0) +
                0.0722 * lin(px[i + 2] ?? 0);
            count += 1;
        }
    }
    return sum / count;
}

describe("DOOM-08: the inventory's pictures", () => {
    const built = buildIcons([readWad(iwad(SPRITES), 'doom2.wad')]);

    it('every slot and Ammo card names a picture the extractor builds; only the Fist none', () => {
        const builtIds = new Set(built.map(o => o.id));
        const layouts = catalogue.inventoryLayouts;
        const slots = layouts.flatMap(l =>
            l.kind === 'slotGrid' ? l.slots.flatMap(slotItemIds) : [],
        );
        const ammo = layouts.flatMap(l =>
            l.kind === 'counters' && l.id === 'ammo' ? l.counters : [],
        );
        const named = [
            ...slots.map(id => catalogue.items.find(i => i.id === id)),
            catalogue.items.find(i => i.id === 'backpack'),
            ...ammo.map(id => catalogue.counters.find(c => c.id === id)),
        ];
        expect(named.filter(x => x?.icon === undefined).map(x => x?.id)).toEqual(['fist']);
        expect(
            named.flatMap(x => (x?.icon === undefined || builtIds.has(x.icon) ? [] : [x.icon])),
        ).toEqual([]);
        /* and the extractor builds nothing the catalogue doesn't name */
        const iconsNamed = new Set(named.map(x => x?.icon));
        expect([...builtIds].filter(id => !iconsNamed.has(id))).toEqual([]);
    });

    it('builds each from its own sprite, four times as large, as pictures the core takes', () => {
        expect(built.map(o => o.id)).toEqual(Object.keys(DOOM_ICON_SPRITES));
        expect(built.filter(o => !isValidAssetOutput(o)).map(o => o.id)).toEqual([]);
        const shotgun = images(built).find(o => o.id === 'shotgun');
        const at = SPRITES.indexOf('SHOTA0');
        /* spriteLumps' sprite i is (2 + i % 3) × (3 + i) in colour 1 + i */
        expect([shotgun?.width, shotgun?.height]).toEqual([(2 + (at % 3)) * 4, (3 + at) * 4]);
        expect([...(shotgun?.pixels.subarray(0, 4) ?? [])]).toEqual([
            1 + at,
            2 * (1 + at),
            3 * (1 + at),
            255,
        ]);
        expect(new Set(images(built).map(o => o.pixels.join())).size).toBe(built.length);
    });

    it("reads the IWADs alone: a PWAD's pickup picture isn't the game's", () => {
        const pwad = buildWad([
            { name: 'S_START' },
            { name: 'SGN2A0', data: pictureLump(9, 9, 200) },
            { name: 'S_END' },
        ]);
        const inputs = [
            inputOf('doom.wad', iwad(SPRITES.filter(s => s !== 'SGN2A0'))),
            inputOf('mod.wad', pwad),
        ];
        const ex = doomAssetExtractor();
        expect(ex.listAssets(inputs, 'files').assets.map(a => a.id)).toContain(ICON_ASSET);
        const ids = ex.buildAsset(ICON_ASSET, inputs).map(o => o.id);
        expect(ids).toContain('shotgun');
        expect(ids).not.toContain('super_shotgun');
    });

    it('lists no pictures from PWADs alone, and says why', () => {
        const pwad = buildWad(squareRoomLumps([]));
        const list = doomAssetExtractor().listAssets([inputOf('room.wad', pwad)], 'files');
        expect(list.assets.map(a => a.id)).not.toContain(ICON_ASSET);
        expect(list.notes).toContain("no IWAD in these files: the inventory's pictures need one");
    });
});

describe('DOOM-09: a picture missing from the IWADs', () => {
    /* id's Doom IWAD has neither the Super Shotgun nor a pistol pickup */
    it("leaves out the Super Shotgun's, which only Doom II carries, and says so", () => {
        const doom1 = SPRITES.filter(s => s !== 'SGN2A0' && s !== 'PISTA0');
        expect([...OPTIONAL_ICONS.keys()]).toEqual(['pistol', 'super_shotgun']);
        const out = buildIcons([readWad(iwad(doom1), 'doom.wad')]);
        expect(out.map(o => o.id)).toEqual(
            Object.keys(DOOM_ICON_SPRITES).filter(id => id !== 'super_shotgun' && id !== 'pistol'),
        );
        const list = doomAssetExtractor().listAssets([inputOf('doom.wad', iwad(doom1))], 'files');
        expect(list.notes).toEqual([
            "id's IWADs have no picture of the pistol: its slot shows its name",
            "the super shotgun's picture needs Doom II's IWAD: its slot shows its name",
        ]);
    });

    /* id's IWADs (Doom, Doom II, Final Doom) have no PISTA0: the engine names no pistol pickup
     * sprite, and GZDoom ships its own. Only Freedoom's carry one. Why: on 2026-12-17 the PC's
     * inventory pictures failed "no IWAD in these files has the sprite PISTA0 (pistol)" */
    it("leaves out the Pistol's, which only Freedoom's IWADs carry, and says so", () => {
        const ids = SPRITES.filter(s => s !== 'PISTA0');
        const out = buildIcons([readWad(iwad(ids), 'doom2.wad')]);
        expect(out.map(o => o.id)).toEqual(
            Object.keys(DOOM_ICON_SPRITES).filter(id => id !== 'pistol'),
        );
        const list = doomAssetExtractor().listAssets([inputOf('doom2.wad', iwad(ids))], 'files');
        expect(list.assets.map(a => a.id)).toContain(ICON_ASSET);
        expect(list.notes).toEqual([
            "id's IWADs have no picture of the pistol: its slot shows its name",
        ]);
    });

    it('builds the Pistol and Super Shotgun from Freedoom 2, which has both', () => {
        const out = buildIcons([readWad(iwad(SPRITES), 'freedoom2.wad')]);
        expect(out.map(o => o.id)).toEqual(expect.arrayContaining(['pistol', 'super_shotgun']));
        const list = doomAssetExtractor().listAssets(
            [inputOf('freedoom2.wad', iwad(SPRITES))],
            'files',
        );
        expect(list.notes).toEqual([]);
    });

    it('takes it from Doom II when the folder has both', () => {
        const out = buildIcons([
            readWad(iwad(SPRITES.filter(s => s !== 'SGN2A0')), 'doom.wad'),
            readWad(iwad(SPRITES), 'doom2.wad'),
        ]);
        expect(out.map(o => o.id)).toContain('super_shotgun');
    });

    it('DOOM-11: builds in a fresh extractor from the KEX folder, its .kpf zip left unread', () => {
        const folder = [
            inputOf('Common.kpf', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0])),
            inputOf('doom2.wad', iwad(SPRITES)),
        ];
        const out = doomAssetExtractor().buildAsset(ICON_ASSET, folder);
        expect(out.map(o => o.id)).toEqual(Object.keys(DOOM_ICON_SPRITES));
    });

    it('stops on any other, naming its sprite', () => {
        const wad = readWad(iwad(SPRITES.filter(s => s !== 'SHOTA0')), 'doom.wad');
        expect(() => buildIcons([wad])).toThrow(
            /no IWAD in these files has the sprite SHOTA0 \(shotgun\)/,
        );
    });
});

/* DOOM-10: the mean luminance of the pictures' opaque pixels, measured from Freedoom 2 (BSD) by
 * the gated test below; the player's own IWADs are measured by local-wads.test.ts */
const FREEDOOM_ICON_LUMINANCE = 0.108;

it('DOOM-10: the pictures stand at 3:1 or better off their slots', () => {
    expect(slotIconContrast(pack.theme ?? {}, FREEDOOM_ICON_LUMINANCE)).toBeGreaterThanOrEqual(
        MIN_ICON_CONTRAST,
    );
});

/* Freedoom 2 (BSD licence, `yarn golden` fetches it), when FREEDOOM2_WAD names it */
const FREEDOOM = process.env.FREEDOOM2_WAD;

describe.skipIf(!FREEDOOM)("DOOM-10: Freedoom 2's pictures", () => {
    it('are as light as the slots test takes them to be', () => {
        const bytes = fs.readFileSync(FREEDOOM ?? '');
        const out = buildIcons([readWad(bytes, path.basename(FREEDOOM ?? ''))]);
        expect(out.map(o => o.id)).toEqual(Object.keys(DOOM_ICON_SPRITES));
        expect(meanIconLuminance(out)).toBeCloseTo(FREEDOOM_ICON_LUMINANCE, 3);
    });
});

/* the player's own IWADs (commercial, never committed), when DOOM_WADS names them: their
 * pictures measured as they're built, with no figure from them written here */
const WADS = process.env.DOOM_WADS?.split(':').filter(Boolean) ?? [];

describe.skipIf(WADS.length === 0)("DOOM-10: the player's pictures", () => {
    it('stand at 3:1 or better off their slots', () => {
        const wads = WADS.map(f => readWad(fs.readFileSync(f), path.basename(f)));
        const out = buildIcons(wads.filter(w => w.kind === 'IWAD'));
        expect(slotIconContrast(pack.theme ?? {}, meanIconLuminance(out))).toBeGreaterThanOrEqual(
            MIN_ICON_CONTRAST,
        );
    });
});
