import { describe, expect, it } from 'vitest';
import { campaignForWads, campaignMapId, mapNameOf, wadsFromCommandLine } from './campaigns.js';

describe('campaigns', () => {
    it('is the first PWAD, else the IWAD, by file name', () => {
        expect(campaignForWads(['/s/DOOM2.WAD'])).toBe('doom2');
        expect(campaignForWads(['/s/doom2.wad', '/s/nerve.wad', '/s/extra.wad'])).toBe('nerve');
        expect(() => campaignForWads([])).toThrow();
    });

    it('reads the IWAD and PWADs from a source port command line', () => {
        expect(
            wadsFromCommandLine([
                'dsda',
                '-iwad',
                'a.wad',
                '-file',
                'b.wad',
                'c.wad',
                '-warp',
                '1',
            ]),
        ).toEqual(['a.wad', 'b.wad', 'c.wad']);
        expect(wadsFromCommandLine(['dsda', '-file', 'b.wad'])).toEqual([]);
    });

    it('scopes map ids and reads the map name back', () => {
        expect(campaignMapId('plutonia', 'MAP01')).toBe('plutonia.map01');
        expect(mapNameOf('plutonia.map01')).toBe('MAP01');
    });
});
