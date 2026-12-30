import { describe, expect, it } from 'vitest';
import type { InputFile } from '@mabelguide/sdk';
import { MENU_ARCHIVE, readMenuTitles } from './menu-titles.js';
import { buildKpf, menuKpf, menuScript } from './synthetic-kpf.js';

const archive = (bytes: Uint8Array): InputFile => ({
    name: MENU_ARCHIVE,
    size: bytes.length,
    read: (o, l) => bytes.subarray(o, o + l),
});
const MAPS = {
    doom: {
        '1': [
            { name: 'E1M1: The Gatehouse', lump: 'E1M1' },
            { name: 'E1M2: Warden\'s "Rest" {east}', lump: 'e1m2' },
        ],
        '2': [{ name: 'E2M1: Low Road', lump: 'E2M1' }],
    },
    doom2: { '1': [{ name: 'MAP01: Culvert', lump: 'MAP01' }] },
};

const LOCAL_HEADER = 0x04034b50;
const DIRECTORY_ENTRY = 0x02014b50;

/* the menu's archive with the first `signature` in it overwritten */
const without = (signature: number): Buffer => {
    const bytes = menuKpf(MAPS);
    const sought = Buffer.alloc(4);
    sought.writeUInt32LE(signature);
    /* the menu is the second file: its own local header, and the directory's first entry */
    const at = bytes.indexOf(sought, signature === LOCAL_HEADER ? 4 : 0);
    bytes.writeUInt32LE(0, at);
    return bytes;
};

describe("DOOM-22: the level names in the re-release's menu", () => {
    it('reads every level of every campaign, quotes and braces in a name included', () => {
        expect(readMenuTitles(archive(menuKpf(MAPS)))).toEqual(
            new Map([
                [
                    'doom',
                    new Map([
                        ['E1M1', 'E1M1: The Gatehouse'],
                        ['E1M2', 'E1M2: Warden\'s "Rest" {east}'],
                        ['E2M1', 'E2M1: Low Road'],
                    ]),
                ],
                ['doom2', new Map([['MAP01', 'MAP01: Culvert']])],
            ]),
        );
    });

    it('finds the directory behind a comment', () => {
        const bytes = buildKpf([{ name: 'menu/index.js', data: menuScript(MAPS) }], 'a comment');
        expect(readMenuTitles(archive(bytes)).get('doom2')?.get('MAP01')).toBe('MAP01: Culvert');
    });

    it.each([
        ['a file that is no zip', Buffer.from('PK, but no more'), 'not a zip'],
        ['no menu', buildKpf([{ name: 'a.txt', data: 'a' }]), 'it has no menu/index.js'],
        [
            'a compressed menu',
            buildKpf([{ name: 'menu/index.js', data: 'x', method: 8 }]),
            'menu/index.js is compressed',
        ],
        [
            'a menu with no level list',
            buildKpf([{ name: 'menu/index.js', data: "JSON.parse('{}')" }]),
            'menu/index.js lists no levels',
        ],
        ['a directory entry that is none', without(DIRECTORY_ENTRY), 'a broken directory'],
        [
            'a menu that is elsewhere',
            without(LOCAL_HEADER),
            "menu/index.js isn't where the directory says",
        ],
        [
            'an archive cut short',
            menuKpf(MAPS).subarray(200),
            'a record points outside the file',
        ],
    ])('says why on %s', (_what, bytes, message) => {
        expect(() => readMenuTitles(archive(bytes))).toThrow(message);
    });

    it('refuses levels of another shape', () => {
        const bytes = buildKpf([
            { name: 'menu/index.js', data: `JSON.parse('{"maps":{"doom":{"1":[{"name":1}]}}}')` },
        ]);
        expect(() => readMenuTitles(archive(bytes))).toThrow(/invalid_type/);
    });
});
