import type { InputFile } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { doomAssetExtractor } from './assets.js';
import { buildWad, squareRoomLumps } from './synthetic-wad.js';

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
