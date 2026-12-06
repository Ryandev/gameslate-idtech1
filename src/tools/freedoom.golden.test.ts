import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { floorplanToSvg, type AssetOutput, type InputFile } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { doomAssetExtractor } from './assets.js';

/*
 * Freedoom 2 (BSD licence, downloaded by scripts/fetch-freedoom.mjs, pinned by sha256) through the
 * extractor: a hash of every output, against golden/freedoom2.json. Floorplans are hashed
 * as the SVG the core writes; images as raw RGBA (the core encodes the PNG).
 * Skipped unless FREEDOOM2_WAD names the WAD. UPDATE_GOLDEN=1 rewrites the golden file.
 */

const WAD = process.env.FREEDOOM2_WAD;
const GOLDEN = path.join(__dirname, 'golden/freedoom2.json');
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

function hashOf(o: AssetOutput): string {
    switch (o.kind) {
        case 'floorplan':
            return sha(floorplanToSvg(o.drawing));
        case 'location':
            return sha(JSON.stringify(o.location));
        case 'nav':
            return sha(JSON.stringify(o.graph));
        case 'mesh':
            return sha(o.data);
        case 'image':
            return sha(o.pixels);
        case 'notes':
            return sha(o.json);
        case 'labels':
            return sha(JSON.stringify(o.missions));
    }
}

describe.skipIf(!WAD)('Freedoom 2 extraction', () => {
    it('builds every map exactly as before', () => {
        const bytes = fs.readFileSync(WAD ?? '');
        const input: InputFile = {
            name: 'freedoom2.wad',
            size: bytes.length,
            read: (o, l) => bytes.subarray(o, o + l),
        };
        const extractor = doomAssetExtractor();
        const { assets, notes } = extractor.listAssets([input], 'files');
        const hashes: Record<string, string> = {};
        for (const asset of assets) {
            for (const o of extractor.buildAsset(asset.id, [input])) {
                hashes[`${o.kind}:${o.id}`] = hashOf(o);
            }
        }
        const actual = { assets: assets.length, notes, hashes };
        if (process.env.UPDATE_GOLDEN) {
            fs.writeFileSync(GOLDEN, `${JSON.stringify(actual, null, 2)}\n`);
        }
        expect(actual).toEqual(JSON.parse(fs.readFileSync(GOLDEN, 'utf8')));
    }, 300_000);
});
