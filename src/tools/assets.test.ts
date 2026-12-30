import { ActorNotesFileSchema, type InputFile } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { campaignForWads, campaignMapId } from '../campaigns.js';
import { DOOM_ICON_SPRITES } from '../icons.js';
import { doomAssetExtractor } from './assets.js';
import { menuKpf } from './synthetic-kpf.js';
import { buildWad, spriteLumps, squareRoomLumps } from './synthetic-wad.js';

const inputOf = (name: string, bytes: Uint8Array): InputFile => ({
    name,
    size: bytes.length,
    read: (o, l) => bytes.subarray(o, o + l),
});

describe('doomAssetExtractor on WADs picked one by one', () => {
    it('DOOM-04: leaves out the files the core hands in beside them', () => {
        const inputs = [
            inputOf('room.wad', buildWad(squareRoomLumps([]))),
            inputOf('registry/manifest.json', new TextEncoder().encode('{\n  "locations": {}\n}')),
            inputOf('downloads/textures', new Uint8Array([1, 2, 3])),
        ];
        const { assets } = doomAssetExtractor().listAssets(inputs, 'files');
        expect(assets.map(a => a.id)).toContain('room.map01');
    });
});

describe('doomAssetExtractor with only the files the core adds', () => {
    it('finds no campaign', () => {
        const inputs = [
            inputOf('registry/manifest.json', new TextEncoder().encode('{}')),
            inputOf('downloads/x', new Uint8Array([1, 2, 3])),
        ];
        expect(doomAssetExtractor().listAssets(inputs, 'files')).toEqual({
            assets: [],
            notes: ['no known Doom campaign in these files'],
        });
    });
});

/*
 * The core builds in fresh sandboxes (each builder thread its own) that never ran listAssets, so
 * buildAsset can't lean on the pick listAssets was told. On the PC, every Doom asset failed with
 * "Common.kpf: not a WAD": a fresh extractor took the KEX re-release's whole folder (its .kpf zip,
 * DLLs, logs) as WADs picked one by one.
 */
describe('DOOM-11: a fresh extractor builds from a folder of more than WADs', () => {
    const PLAYPAL = { name: 'PLAYPAL', data: Buffer.alloc(768) };
    const folder = () => [
        inputOf('Common.kpf', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
        inputOf('doom2.wad', buildWad([PLAYPAL, ...squareRoomLumps([])], 'IWAD')),
        inputOf('engine.dll', new Uint8Array([0x4d, 0x5a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
        /* a second campaign, so the folder's WADs taken as one picked set would be named tnt */
        inputOf('tnt.wad', buildWad([PLAYPAL, ...squareRoomLumps([])], 'IWAD')),
        inputOf('registry/manifest.json', new TextEncoder().encode('{}')),
    ];

    it('builds a map, never reading the .kpf or the DLL as a WAD', () => {
        const out = doomAssetExtractor().buildAsset('doom2.map01', folder());
        expect(out.map(o => o.kind)).toEqual(['floorplan', 'location', 'nav', 'mesh']);
    });

    it('DOOM-35: builds a level whose every line the automap hides without a 3D map', () => {
        const DONT_DRAW = 0x80;
        const LINEDEF_BYTES = 14;
        const lumps = squareRoomLumps([]).map(l => {
            if (l.name !== 'LINEDEFS' || !l.data) return l;
            const data = Buffer.from(l.data);
            for (let o = 4; o < data.length; o += LINEDEF_BYTES)
                data.writeUInt16LE(data.readUInt16LE(o) | DONT_DRAW, o);
            return { ...l, data };
        });
        const wad = inputOf('doom2.wad', buildWad([PLAYPAL, ...lumps], 'IWAD'));
        const out = doomAssetExtractor().buildAsset('doom2.map01', [wad]);
        expect(out.map(o => o.kind)).toEqual(['floorplan', 'location', 'nav']);
    });

    it("builds a campaign's textures", () => {
        const out = doomAssetExtractor().buildAsset('atlas.doom2', folder());
        expect(out.map(o => `${o.kind}:${o.id}`)).toEqual(['image:doom2']);
    });

    it('still builds WADs picked one by one, under a name no campaign has', () => {
        const picked = [inputOf('room.wad', buildWad([PLAYPAL, ...squareRoomLumps([])]))];
        const out = doomAssetExtractor().buildAsset('room.map01', picked);
        expect(out.map(o => o.kind)).toEqual(['floorplan', 'location', 'nav', 'mesh']);
    });

    it('says which picked file is no WAD, and leaves it out', () => {
        const picked = [
            inputOf('room.wad', buildWad([PLAYPAL, ...squareRoomLumps([])])),
            inputOf('Common.kpf', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0])),
        ];
        const { assets, notes } = doomAssetExtractor().listAssets(picked, 'files');
        expect(assets.map(a => a.id)).toContain('room.map01');
        expect(notes).toContain('Common.kpf is not a WAD: left out');
    });

    /* the manifest asks for every .wad (DOOM-42): one that is no campaign is never opened */
    it('DOOM-42: a folder’s WAD of no known campaign is not opened, listed or built, beside known ones or alone', () => {
        const opened: string[] = [];
        const watched = (name: string): InputFile => {
            const wad = inputOf(name, buildWad([PLAYPAL, ...squareRoomLumps([])], 'IWAD'));
            return {
                ...wad,
                read: (o, l) => {
                    opened.push(name);
                    return wad.read(o, l);
                },
            };
        };
        const strangers = ['dsda-doom.wad', 'mymod.wad', 'freedm.wad'];
        const inputs = [...folder(), ...strangers.map(watched), watched('Plutonia.WAD')];
        const { assets, notes } = doomAssetExtractor().listAssets(inputs, 'folder');
        const ids = assets.map(a => a.id).join(' ');
        expect(ids).toContain('doom2.map01');
        expect(ids).toContain('plutonia.map01');
        expect(ids).not.toMatch(/dsda|mymod|freedm/);
        expect(notes.join(' ')).not.toMatch(/dsda|mymod|freedm/);
        const built = ['doom2.map01', 'plutonia.map01', 'atlas.doom2'];
        for (const id of built) doomAssetExtractor().buildAsset(id, inputs);
        /* the watch works: the known WAD beside them was read through it */
        expect(new Set(opened)).toEqual(new Set(['Plutonia.WAD']));
        expect(doomAssetExtractor().listAssets(strangers.map(watched), 'folder')).toEqual({
            assets: [],
            notes: ['no known Doom campaign in these files'],
        });
        expect(new Set(opened)).toEqual(new Set(['Plutonia.WAD']));
    });

    it('stops on an asset none of the files holds, naming it', () => {
        expect(() => doomAssetExtractor().buildAsset('plutonia.map01', folder())).toThrow(
            'no asset plutonia.map01',
        );
    });
});

/* DOOM-17: Ref's monsters, named by whose IWAD is played */
describe("DOOM-17: the extractor builds Ref's monsters", () => {
    const PLAYPAL = { name: 'PLAYPAL', data: Buffer.alloc(768) };
    const iwadNamed = (name: string) =>
        inputOf(
            name,
            buildWad(
                [PLAYPAL, ...squareRoomLumps([{ x: 32, y: 32, type: 3001 }]), ...spriteLumps(['TROOA1'])],
                'IWAD',
            ),
        );
    const namesIn = (out: ReturnType<ReturnType<typeof doomAssetExtractor>['buildAsset']>) =>
        out.flatMap(o =>
            o.kind === 'notes' ? Object.keys(ActorNotesFileSchema.parse(JSON.parse(o.json)).actors) : [],
        );

    it('lists them as an asset', () => {
        const { assets } = doomAssetExtractor().listAssets([iwadNamed('doom2.wad')], 'files');
        expect(assets).toContainEqual({ id: 'enemies.files', label: "Ref's monsters" });
    });

    it("names them by Freedoom's names from a Freedoom IWAD, and by Doom's from id's", () => {
        expect(namesIn(doomAssetExtractor().buildAsset('enemies.files', [iwadNamed('freedoom2.wad')]))).toEqual([
            'serpentipede',
        ]);
        expect(namesIn(doomAssetExtractor().buildAsset('enemies.files', [iwadNamed('doom2.wad')]))).toEqual([
            'imp',
        ]);
    });
    it('takes the names from the IWAD wherever it stands in the pick', () => {
        const mod = inputOf('mod.wad', buildWad(squareRoomLumps([{ x: 32, y: 32, type: 3001 }])));
        expect(
            namesIn(doomAssetExtractor().buildAsset('enemies.files', [mod, iwadNamed('freedoom2.wad')])),
        ).toEqual(['serpentipede']);
    });

    /* a fresh builder isn't told the pick: the monsters' asset names it, so a mod picked with
     * Doom II's IWAD isn't built as the folder grouping's Doom II alone */
    it("builds a fresh builder's monsters from the pick the list showed", () => {
        const doom2 = inputOf(
            'doom2.wad',
            buildWad(
                [
                    PLAYPAL,
                    ...squareRoomLumps([{ x: 32, y: 32, type: 3001 }]),
                    ...spriteLumps(['TROOA1', 'CYBRA1']),
                ],
                'IWAD',
            ),
        );
        const mod = inputOf('mod.wad', buildWad(squareRoomLumps([{ x: 32, y: 32, type: 16 }])));
        expect(namesIn(doomAssetExtractor().buildAsset('enemies.files', [doom2, mod]))).toEqual([
            'cyberdemon',
        ]);
        expect(namesIn(doomAssetExtractor().buildAsset('enemies.folder', [doom2, mod]))).toEqual([
            'imp',
        ]);
    });
});

/* id's doom.wad and doom2.wad carry no level names, but the re-release's menu, in the same folder,
 * does (menu-titles.ts) */
describe('DOOM-22: levels the WADs leave unnamed take the names of the menu beside them', () => {
    const PLAYPAL = { name: 'PLAYPAL', data: Buffer.alloc(768) };
    const wad = (name: string, umapinfo?: string) =>
        inputOf(
            name,
            buildWad(
                [
                    PLAYPAL,
                    ...(umapinfo ? [{ name: 'UMAPINFO', data: Buffer.from(umapinfo) }] : []),
                    ...squareRoomLumps([]),
                ],
                'IWAD',
            ),
        );
    const menu = (name = 'Common.kpf') =>
        inputOf(
            name,
            menuKpf({
                doom: {},
                doom2: { '1': [{ name: 'MAP01: Culvert', lump: 'MAP01' }] },
                tnt: { '1': [{ name: 'MAP01: From the menu', lump: 'MAP01' }] },
            }),
        );
    const nameOf = (id: string, files: InputFile[]) =>
        doomAssetExtractor()
            .buildAsset(id, files)
            .flatMap(o => (o.kind === 'location' ? [o.location.name] : []));

    it("names Doom II's level from the menu, in the asset list and in a fresh builder", () => {
        const files = [menu(), wad('doom2.wad')];
        const { assets, notes } = doomAssetExtractor().listAssets(files, 'folder');
        expect(assets.find(a => a.id === 'doom2.map01')?.label).toBe('Doom II: MAP01: Culvert');
        expect(notes.filter(n => n.includes('level names'))).toEqual([]);
        expect(nameOf('doom2.map01', files)).toEqual(['MAP01: Culvert']);
    });

    it("keeps a WAD's own names over the menu's", () => {
        const files = [menu(), wad('tnt.wad', 'map MAP01 { levelname = "Its own" }')];
        expect(nameOf('tnt.map01', files)).toEqual(['Its own']);
    });

    it('goes by number with no menu beside the WADs, and says nothing of it', () => {
        const files = [wad('doom2.wad')];
        const { notes } = doomAssetExtractor().listAssets(files, 'folder');
        expect(notes.filter(n => n.includes('level names'))).toEqual([]);
        expect(nameOf('doom2.map01', files)).toEqual(['MAP01']);
    });

    it('goes by number, saying why, when the menu can’t be read', () => {
        const files = [inputOf('Common.kpf', new Uint8Array(64)), wad('doom2.wad')];
        const { assets, notes } = doomAssetExtractor().listAssets(files, 'folder');
        expect(notes).toContain(
            "Common.kpf: no level names read, so Doom's and Doom II's levels go by number (not a zip)",
        );
        expect(assets.find(a => a.id === 'doom2.map01')?.label).toBe('Doom II: MAP01');
        expect(nameOf('doom2.map01', files)).toEqual(['MAP01']);
    });
});

describe('DOOM-23: the level being played builds first', () => {
    it("names each level's place on its asset, as the live source names it, and none on the rest", () => {
        const doom2 = inputOf(
            'doom2.wad',
            buildWad([{ name: 'PLAYPAL', data: Buffer.alloc(768) }, ...squareRoomLumps([])], 'IWAD'),
        );
        const extractor = doomAssetExtractor();
        const { assets } = extractor.listAssets([doom2], 'folder');
        expect(assets.filter(a => a.locations).map(a => [a.id, a.locations])).toEqual([
            ['doom2.map01', ['doom2.map01']],
        ]);
        /* the place its build writes is the one it was listed under */
        const built = extractor.buildAsset('doom2.map01', [doom2]);
        expect(built.flatMap(o => (o.kind === 'location' ? [o.id] : []))).toEqual(['doom2.map01']);
    });
});

/* A newcomer's folder: the port and Freedoom's WADs, no Steam re-release (#20). "No known Doom
 * campaign in these files" was all it said until 2026-12-29. */
describe("DOOM-40: Freedoom's maps build from a folder", () => {
    const PLAYPAL = { name: 'PLAYPAL', data: Buffer.alloc(768) };
    /* every picture's sprite but the Pistol's, which only Freedoom's IWADs carry (DOOM-09) */
    const sprites = Object.values(DOOM_ICON_SPRITES).filter(s => s !== DOOM_ICON_SPRITES.pistol);
    const iwad = (name: string, extra: string[] = []) =>
        inputOf(
            name,
            buildWad(
                [
                    PLAYPAL,
                    ...spriteLumps([...sprites, ...extra, 'TROOA1']),
                    ...squareRoomLumps([{ x: 32, y: 32, type: 3001 }]),
                ],
                'IWAD',
            ),
        );
    const freedoom1 = () => iwad('freedoom1.wad', [DOOM_ICON_SPRITES.pistol]);
    const freedoom2 = () => iwad('FREEDOOM2.WAD', [DOOM_ICON_SPRITES.pistol]);
    const locationsIn = (files: InputFile[]) =>
        doomAssetExtractor()
            .listAssets(files, 'folder')
            .assets.flatMap(a => a.locations ?? []);
    /* each monster and the levels its card names */
    const actorsIn = (files: InputFile[]) =>
        doomAssetExtractor()
            .buildAsset('enemies.folder', files)
            .flatMap(o =>
                o.kind === 'notes'
                    ? Object.entries(ActorNotesFileSchema.parse(JSON.parse(o.json)).actors)
                    : [],
            )
            .map(([id, facts]) => [id, facts.where]);
    const iconsIn = (files: InputFile[]) =>
        doomAssetExtractor()
            .buildAsset('icons', files)
            .flatMap(o => (o.kind === 'image' ? [o.id] : []));

    it('lists both phases, by the ids the live source gives them', () => {
        expect(locationsIn([freedoom1(), freedoom2()])).toEqual([
            campaignMapId(campaignForWads(['/home/user/Games/Freedoom/freedoom1.wad']), 'MAP01'),
            campaignMapId(campaignForWads(['/home/user/Games/Freedoom/FREEDOOM2.WAD']), 'MAP01'),
        ]);
    });

    it("builds one, with Freedoom's monsters", () => {
        const out = doomAssetExtractor().buildAsset('freedoom1.map01', [freedoom1()]);
        expect(out.map(o => o.kind)).toEqual(['floorplan', 'location', 'nav', 'mesh']);
        expect(actorsIn([freedoom1()])).toEqual([['serpentipede', ['MAP01']]]);
        expect(iconsIn([freedoom1()])).toContain('pistol');
    });

    it("builds id's maps too where both are, with Ref's monsters and the pictures id's alone", () => {
        const both = [freedoom1(), iwad('doom2.wad')];
        expect(locationsIn(both)).toEqual(['doom2.map01', 'freedoom1.map01']);
        expect(actorsIn(both)).toEqual([['imp', ['MAP01']]]);
        /* Freedoom's own Handgun isn't lent to Doom's Pistol */
        expect(iconsIn(both)).not.toContain('pistol');
        const { notes } = doomAssetExtractor().listAssets(both, 'folder');
        expect(notes.join()).toContain('no picture of the pistol');
    });
});
