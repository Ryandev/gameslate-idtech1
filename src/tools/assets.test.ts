import { ActorNotesFileSchema, type InputFile } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { doomAssetExtractor } from './assets.js';
import { menuKpf } from './synthetic-kpf.js';
import { buildWad, spriteLumps, squareRoomLumps, twoRoomsLumps } from './synthetic-wad.js';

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

    it("builds a campaign's textures", () => {
        const out = doomAssetExtractor().buildAsset('atlas.doom2', folder());
        expect(out.map(o => `${o.kind}:${o.id}`)).toEqual(['image:doom2']);
    });

    it('still builds WADs picked one by one, under a name no campaign has', () => {
        const picked = [inputOf('room.wad', buildWad([PLAYPAL, ...squareRoomLumps([])]))];
        const out = doomAssetExtractor().buildAsset('room.map01', picked);
        expect(out.map(o => o.kind)).toEqual(['floorplan', 'location', 'nav', 'mesh']);
    });

    it("DOOM-26: a route waits for the flag its switch's pin ticks from", () => {
        /* an S1 switch (103) opens the door between the rooms */
        const lumps = twoRoomsLumps(
            { floor: 0, ceiling: 0, tag: 7 },
            {},
            { westWall: { special: 103, tag: 7 } },
        );
        const picked = [inputOf('room.wad', buildWad([PLAYPAL, ...lumps]))];
        const out = doomAssetExtractor().buildAsset('room.map01', picked);
        const pins = out.flatMap(o =>
            o.kind === 'location' ? (o.location.map?.layers ?? []).flatMap(l => l.landmarks) : [],
        );
        const pin = pins.find(p => p.category === 'switches');
        const links = out.flatMap(o => (o.kind === 'nav' ? o.graph.links : []));
        expect(pin?.collectedBy).toEqual({ flag: 'room.map01.switch_used.0' });
        expect(links).toHaveLength(2);
        for (const l of links) {
            expect(l.requiresLabel).toBe(`a ${pin?.label}`);
            expect(l.requires).toEqual({ any: [pin?.collectedBy, { flag: 'switches_unread' }] });
        }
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
