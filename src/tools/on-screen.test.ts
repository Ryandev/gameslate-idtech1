import fs from 'node:fs';
import path from 'node:path';
import {
    builtAssetProblems,
    guardNotNull,
    manualProblems,
    manualReachProblems,
    type InputFile,
} from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from '../catalogue.js';
import { DOOM_ICON_SPRITES } from '../icons.js';
import { ALL_NAMED, doomNamesIn } from '../doom-names-in.js';
import {
    DOOM_SCREEN,
    ON_SCREEN,
    ON_SCREEN_CALLOUTS,
    ON_SCREEN_PICTURE,
} from '../on-screen-text.js';
import { doomAssetExtractor } from './assets.js';
import { failWithoutWadUnderGolden } from './golden-run.js';
import { buildOnScreen, drawDoomScreen } from './on-screen.js';
import { buildWad, pictureLump, spriteLumps, type LumpSpec } from './synthetic-wad.js';
import { readWad } from './wad.js';

/* hand-made pictures, never the game's: each its own colour (n, 2n, 3n), so a pixel says whose it is */
const PALETTE = Buffer.from(
    Array.from({ length: 768 }, (_, i) => (Math.floor(i / 3) * ((i % 3) + 1)) & 0xff),
);
const LETTERS = [...new Set('PICKEDUPSOMEAMMO.')].map(c => `STCFN0${c.charCodeAt(0)}`);
const SIZES: [names: string[], width: number, height: number][] = [
    [['STBAR'], 320, 32],
    [['STARMS'], 38, 32],
    [['STFST00'], 24, 29],
    [['STKEYS0'], 7, 5],
    [['STTPRCNT', ...[...'0123456789'].map(d => `STTNUM${d}`)], 13, 16],
    [[...'0123456789'].flatMap(d => [`STGNUM${d}`, `STYSNUM${d}`]), 4, 6],
    [LETTERS, 7, 7],
    [['SHTGA0'], 40, 160],
];
const NAMED = SIZES.flatMap(([names, w, h]) => names.map(name => ({ name, w, h })));
const colourOf = (name: string) => 1 + NAMED.findIndex(p => p.name === name);
const FLAT = 80;
const WALL = 81;

/* a texture of one patch, itself: PNAMES names it, TEXTURE1 lays it at the corner */
function wallLumps(): LumpSpec[] {
    const names = Buffer.alloc(12);
    names.writeInt32LE(1, 0);
    names.write('WALLP', 4);
    const texture = Buffer.alloc(8 + 32);
    texture.writeInt32LE(1, 0);
    texture.writeInt32LE(8, 4);
    texture.write('BROWN1', 8);
    texture.writeInt16LE(8, 20);
    texture.writeInt16LE(8, 22);
    texture.writeInt16LE(1, 28);
    return [
        { name: 'PNAMES', data: names },
        { name: 'TEXTURE1', data: texture },
        { name: 'P_START' },
        { name: 'WALLP', data: pictureLump(8, 8, WALL) },
        { name: 'P_END' },
    ];
}

const iwad = (without: readonly string[] = []) =>
    buildWad(
        [
            { name: 'PLAYPAL', data: PALETTE },
            ...NAMED.map(({ name, w, h }) => ({ name, data: pictureLump(w, h, colourOf(name)) })),
            ...wallLumps(),
            { name: 'F_START' },
            { name: 'FLOOR4_8', data: Buffer.alloc(4096, FLAT) },
            { name: 'CEIL3_5', data: Buffer.alloc(4096, FLAT) },
            { name: 'F_END' },
            ...spriteLumps(Object.values(DOOM_ICON_SPRITES)),
        ].filter(l => !without.includes(l.name)),
        'IWAD',
    );
const screenOf = (bytes: Uint8Array) => drawDoomScreen([readWad(bytes, 'doom.wad')]);

describe('DOOMREF-06: the picture of the game’s display', () => {
    const pic = screenOf(iwad());
    guardNotNull(pic, 'no picture');
    const colourAt = (x: number, y: number) => pic.pixels[(y * pic.width + x) * 4];

    it.each<[string, number, number, string]>([
        ['the bar', 5, 195, 'STBAR'],
        ['the 2 of the ammo', 19, 172, 'STTNUM2'],
        ['its 4', 43, 172, 'STTNUM4'],
        ['the 8 of the health', 65, 172, 'STTNUM8'],
        ['its percent', 91, 172, 'STTPRCNT'],
        ['the arms’ plate', 105, 198, 'STARMS'],
        ['slot 2, held', 111, 172, 'STYSNUM2'],
        ['slot 4, not held', 135, 172, 'STGNUM4'],
        ['slot 7, not held', 135, 182, 'STGNUM7'],
        ['the face', 150, 190, 'STFST00'],
        ['the 0 of the armour', 220, 172, 'STTNUM0'],
        ['the blue key', 240, 172, 'STKEYS0'],
        ['the first kind’s amount', 277, 174, 'STYSNUM1'],
        ['the last kind’s most', 303, 192, 'STYSNUM3'],
        ['the weapon', 20, 100, 'SHTGA0'],
        ['the message', 0, 0, 'STCFN080'],
    ])('puts %s where the engine does', (_, x, y, name) =>
        expect(colourAt(x, y)).toBe(colourOf(name)),
    );

    it('draws the weapon behind the bar, and a room behind it all', () => {
        expect(colourAt(20, 169)).not.toBe(colourOf('SHTGA0'));
        /* darker the farther it is, but some of each: the floor, the ceiling and the walls */
        for (const [x, y] of [
            [160, 160],
            [160, 20],
            [160, 84],
            [2, 60],
        ] as const)
            expect(colourAt(x, y)).toBeGreaterThan(0);
        expect(pic.pixels.filter((_, i) => i % 4 === 3).every(a => a === 255)).toBe(true);
    });

    it('is one picture in the shape of the game’s 4:3 screen', () => {
        const outputs = buildOnScreen([readWad(iwad(), 'doom.wad')]);
        expect(builtAssetProblems([{ id: 'icons', outputs }])).toEqual([]);
        expect(outputs).toMatchObject([
            { id: ON_SCREEN_PICTURE, purpose: 'icon', width: 1600, height: 1200 },
        ]);
    });

    it('is left out by an IWAD that lacks a part of it, whose other pictures are still built', () => {
        const build = (bytes: Uint8Array) => {
            const input: InputFile = {
                name: 'doom2.wad',
                size: bytes.length,
                read: (o, l) => bytes.subarray(o, o + l),
            };
            return doomAssetExtractor()
                .buildAsset('icons', [input])
                .map(o => o.id);
        };
        const inventory = Object.keys(DOOM_ICON_SPRITES);
        expect(build(iwad())).toEqual([...inventory, ON_SCREEN_PICTURE]);
        for (const part of ['STBAR', 'STTNUM7', 'BROWN1', 'FLOOR4_8'])
            expect(build(iwad(part === 'BROWN1' ? ['TEXTURE1'] : [part])), part).toEqual(inventory);
    });
});

describe('DOOMREF-06: the page', () => {
    it('is one of Ref’s four, and no text of Ref is on none', () => {
        expect(manualProblems(catalogue)).toEqual([]);
        expect(manualReachProblems(catalogue)).toEqual([]);
        expect(catalogue.manual?.sections.map(s => s.title)).toEqual([
            'Story',
            'On screen',
            'How to play',
            'Monsters',
        ]);
    });

    /* the app's disc is 28 px across, and the picture 330 px wide on a phone */
    const PHONE = { x: 330 / DOOM_SCREEN.width, y: 247 / DOOM_SCREEN.height };
    const DISC = 14;
    const placed = ON_SCREEN.flatMap(({ label, mark }) =>
        mark ? [{ label, x: mark[0] * PHONE.x, y: mark[1] * PHONE.y }] : [],
    );

    it('numbers each thing inside the picture, clear of the others on a phone', () => {
        expect(placed).toHaveLength(9);
        expect(ON_SCREEN_CALLOUTS.length).toBeLessThanOrEqual(12);
        for (const [i, a] of placed.entries()) {
            expect(a.x - DISC >= 0 && a.x + DISC <= 330 && a.y - DISC >= 0, a.label).toBe(true);
            for (const b of placed.slice(i + 1))
                expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.label}, ${b.label}`).toBeGreaterThan(
                    2 * DISC,
                );
        }
    });

    it('covers none of the bar or the message with a number', () => {
        for (const p of placed.filter(p => p.label !== 'Messages'))
            expect(p.y + DISC, p.label).toBeLessThanOrEqual(168 * PHONE.y + 1);
        const message = placed.find(p => p.label === 'Messages');
        expect(message && message.x - DISC).toBeGreaterThan(147 * PHONE.x);
    });

    it('uses no name that differs between Doom and Freedoom: the core draws every note in both', () => {
        const renamed = ALL_NAMED.filter(n => n.doom !== n.freedoom).flatMap(n => [
            n.doom,
            n.freedoom,
        ]);
        for (const { label, text } of ON_SCREEN) {
            expect(
                renamed.filter(n => new RegExp(`\\b${n}\\b`, 'i').test(`${label} ${text}`)),
                label,
            ).toEqual([]);
            expect(doomNamesIn(`${label} ${text}`), label).toEqual([]);
        }
    });
});

const WAD = process.env.FREEDOOM2_WAD;
failWithoutWadUnderGolden(WAD);

it.skipIf(!WAD).each(['freedoom1', 'freedoom2'])('DOOMREF-06: is drawn from %s', name => {
    const pic = screenOf(fs.readFileSync(path.join(path.dirname(WAD ?? ''), `${name}.wad`)));
    expect(pic).toMatchObject(DOOM_SCREEN);
    expect(pic?.pixels.filter((_, i) => i % 4 === 3).every(a => a === 255)).toBe(true);
});
