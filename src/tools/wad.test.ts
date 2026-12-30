import { Bytes } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { buildWad, squareRoomLumps } from './synthetic-wad.js';
import { findLump, findMaps, mergeMaps, readWad } from './wad.js';

describe('readWad', () => {
    it('reads the header and directory', () => {
        const data = buildWad(
            [
                { name: 'PLAYPAL', data: Buffer.from([1, 2, 3]) },
                { name: 'endoom', data: Buffer.from([4]) },
            ],
            'IWAD',
        );
        const wad = readWad(data, 'test');
        expect(wad.kind).toBe('IWAD');
        expect(wad.lumps.map(l => l.name)).toEqual(['PLAYPAL', 'ENDOOM']);
        expect([...(wad.lumps[0]?.data.data ?? [])]).toEqual([1, 2, 3]);
    });

    it('finds the last lump of a name', () => {
        const wad = readWad(
            buildWad([
                { name: 'DEHACKED', data: Buffer.from('a') },
                { name: 'DEHACKED', data: Buffer.from('b') },
            ]),
            'test',
        );
        expect(findLump(wad, 'DEHACKED')?.toString('latin1')).toBe('b');
        expect(findLump(wad, 'UMAPINFO')).toBeUndefined();
    });

    it('throws on a bad magic', () => {
        const data = buildWad([]);
        data.write('ZWAD', 0, 'latin1');
        expect(() => readWad(data, 'test')).toThrow(/not a WAD/);
    });

    it('throws when the directory lies outside the file', () => {
        const data = buildWad([{ name: 'A', data: Buffer.from([1]) }]);
        data.writeInt32LE(5, 4);
        expect(() => readWad(data, 'test')).toThrow(/directory/);
    });

    it('throws when a lump lies outside the file', () => {
        const data = buildWad([{ name: 'A', data: Buffer.from([1]) }]);
        data.writeInt32LE(1000, 12 + 1 + 4);
        expect(() => readWad(data, 'test')).toThrow(/lump 0 \(A\)/);
    });
});

describe('findMaps', () => {
    it('discovers Doom, Hexen and UDMF maps by the lump after the marker', () => {
        const wad = readWad(
            buildWad([
                { name: 'PLAYPAL' },
                ...squareRoomLumps([]),
                { name: 'MAP02' },
                { name: 'THINGS' },
                { name: 'LINEDEFS' },
                { name: 'BEHAVIOR' },
                { name: 'MAP03' },
                { name: 'TEXTMAP' },
                { name: 'ZNODES' },
                { name: 'ENDMAP' },
                { name: 'F_START' },
            ]),
            'test',
        );
        const maps = findMaps(wad);
        expect(maps.map(m => [m.name, m.format])).toEqual([
            ['MAP01', 'doom'],
            ['MAP02', 'hexen'],
            ['MAP03', 'udmf'],
        ]);
        expect([...(maps[0]?.lumps.keys() ?? [])]).toEqual([
            'THINGS',
            'LINEDEFS',
            'SIDEDEFS',
            'VERTEXES',
            'SEGS',
            'SSECTORS',
            'NODES',
            'SECTORS',
            'REJECT',
            'BLOCKMAP',
        ]);
    });

    it('throws on a UDMF map without ENDMAP', () => {
        const wad = readWad(buildWad([{ name: 'MAP01' }, { name: 'TEXTMAP' }]), 'test');
        expect(() => findMaps(wad)).toThrow(/ENDMAP/);
    });

    it('lets a later WAD replace a whole map', () => {
        const iwad = readWad(
            buildWad([...squareRoomLumps([]), { name: 'E1M1' }, { name: 'THINGS' }], 'IWAD'),
            'iwad',
        );
        const pwad = readWad(
            buildWad([{ name: 'MAP01' }, { name: 'THINGS', data: Buffer.alloc(10) }]),
            'pwad',
        );
        const maps = mergeMaps([iwad, pwad]);
        expect(maps.map(m => m.name)).toEqual(['MAP01', 'E1M1']);
        expect(maps[0]?.lumps.get('THINGS')?.size).toBe(10);
        expect(maps[0]?.lumps.has('LINEDEFS')).toBe(false);
    });

    it('reads a lump only when its bytes are used, by range', () => {
        const data = buildWad([
            { name: 'A', data: Buffer.from([1]) },
            { name: 'B', data: Buffer.from([2, 3]) },
        ]);
        const reads: Array<[number, number]> = [];
        const wad = readWad(
            {
                size: data.length,
                read: (offset, length) => {
                    reads.push([offset, length]);
                    return new Bytes(data.subarray(offset, offset + length));
                },
            },
            'test',
        );
        const directoryReads = reads.length;
        expect(reads.every(([, length]) => length < data.length)).toBe(true);
        expect([...(wad.lumps[1]?.data.data ?? [])]).toEqual([2, 3]);
        expect(reads.length).toBe(directoryReads + 1);
        expect(wad.lumps[1]?.data.length).toBe(2);
        expect(reads.length).toBe(directoryReads + 1);
    });
});
