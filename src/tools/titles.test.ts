import { describe, expect, it } from 'vitest';
import { buildWad, squareRoomLumps } from './synthetic-wad.js';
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

    it("DOOM-22: never gives a later WAD's own map the name of the one it replaces", () => {
        const map01 = () => readWad(buildWad(squareRoomLumps([])), 'w');
        const named = new Map([
            ['MAP01', 'Culvert'],
            ['MAP02', 'Low Road'],
        ]);
        expect(findTitles([{ wad: map01(), named }, { wad: map01() }])).toEqual(
            new Map([['MAP02', 'Low Road']]),
        );
    });

    it('DOOM-22: keeps a name from a WAD of names alone, listed before the WAD whose map it names', () => {
        const iwad = readWad(buildWad(squareRoomLumps([])), 'i');
        const names = readWad(
            buildWad([{ name: 'UMAPINFO', data: Buffer.from('map MAP01 { levelname = "Weir" }') }]),
            'n',
        );
        const maps = readWad(buildWad(squareRoomLumps([])), 'm');
        const named = new Map([['MAP01', 'Culvert']]);
        expect(findTitles([{ wad: iwad, named }, { wad: names }, { wad: maps }])).toEqual(
            new Map([['MAP01', 'Weir']]),
        );
    });

    it("DOOM-22: keeps a WAD's DEHACKED names over the menu's", () => {
        const wad = readWad(
            buildWad([{ name: 'DEHACKED', data: Buffer.from('HUSTR_1 = Its own') }]),
            'w',
        );
        expect(findTitles([{ wad, named: new Map([['MAP01', 'Culvert']]) }])).toEqual(
            new Map([['MAP01', 'Its own']]),
        );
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
