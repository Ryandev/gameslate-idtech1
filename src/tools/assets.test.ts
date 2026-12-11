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
