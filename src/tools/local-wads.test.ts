import fs from 'node:fs';
import path from 'node:path';
import type { InputFile } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { doomAssetExtractor } from './assets.js';

/*
 * The player's own WADs (commercial, never committed) through the extractor: every listed map
 * builds without an error. Skipped unless DOOM_WADS names them (colon-separated, IWAD first),
 * e.g. DOOM_WADS=~/wads/doom2.wad:~/wads/id1.wad yarn vitest run test/local-wads.test.ts
 */

const WADS = process.env.DOOM_WADS?.split(':').filter(Boolean) ?? [];

function inputFor(file: string): InputFile {
    const bytes = fs.readFileSync(file);
    return {
        name: path.basename(file),
        size: bytes.length,
        read: (o, l) => bytes.subarray(o, o + l),
    };
}

describe.skipIf(WADS.length === 0)("the player's WADs", () => {
    it('builds every map it lists', () => {
        const inputs = WADS.map(inputFor);
        const extractor = doomAssetExtractor();
        const { assets, notes } = extractor.listAssets(inputs, 'files');
        console.log(`${assets.length} assets; notes: ${JSON.stringify(notes)}`);
        const failures: string[] = [];
        for (const asset of assets) {
            try {
                expect(extractor.buildAsset(asset.id, inputs).length).toBeGreaterThan(0);
            } catch (e) {
                failures.push(`${asset.id}: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
        expect(failures).toEqual([]);
    }, 1_800_000);
});
