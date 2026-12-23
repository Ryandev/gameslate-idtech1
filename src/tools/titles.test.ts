import { describe, expect, it } from 'vitest';
import { buildWad } from './synthetic-wad.js';
import { findTitles, parseBexTitles, parseUmapinfoTitles } from './titles.js';
import { readWad } from './wad.js';

describe('map titles', () => {
    it('reads BEX HUSTR strings for both naming schemes', () => {
        const bex = '[STRINGS]\nHUSTR_E1M1 = E1M1: Outer Prison\nHUSTR_3 = level 3: Gate  \n';
        expect(parseBexTitles(bex)).toEqual(
            new Map([
                ['E1M1', 'E1M1: Outer Prison'],
                ['MAP03', 'level 3: Gate'],
            ]),
        );
    });

    it('reads UMAPINFO levelname', () => {
        const umapinfo =
            'map MAP01\n{\n  levelname = "Entryway"\n  next = "MAP02"\n}\nMAP map02 { music = "D_X" }';
        expect(parseUmapinfoTitles(umapinfo)).toEqual(new Map([['MAP01', 'Entryway']]));
    });

    it('lets UMAPINFO and later WADs override', () => {
        const iwad = readWad(
            buildWad([{ name: 'DEHACKED', data: Buffer.from('HUSTR_1 = A\nHUSTR_2 = B') }]),
            'i',
        );
        const pwad = readWad(
            buildWad([{ name: 'UMAPINFO', data: Buffer.from('map MAP02 { levelname = "C" }') }]),
            'p',
        );
        expect(findTitles([{ wad: iwad }, { wad: pwad }])).toEqual(
            new Map([
                ['MAP01', 'A'],
                ['MAP02', 'C'],
            ]),
        );
    });
});
