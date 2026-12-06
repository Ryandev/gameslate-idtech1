import { describe, expect, it } from 'vitest';
import { getFloor, getSectorAt, parseLinedefs, parseThings, readLevel, unsupportedReason } from './level.js';
import { buildWad, int16s, sectorRecords, sidedefs, squareRoomLumps } from './synthetic-wad.js';
import { findMaps, readWad, type WadMap } from './wad.js';

function onlyMap(lumps: Parameters<typeof buildWad>[0]): WadMap {
    const [map] = findMaps(readWad(buildWad(lumps), 'test'));
    if (!map) throw new Error('no map');
    return map;
}

describe('record parsers', () => {
    it('parses THINGS (signed coordinates, unsigned type/flags)', () => {
        const map = onlyMap(squareRoomLumps([{ x: -32, y: 64, type: 2001, flags: 0x14 }]));
        expect(parseThings(map)).toEqual([{ x: -32, y: 64, angle: 0, type: 2001, flags: 0x14 }]);
    });

    it('parses LINEDEFS with a missing left side', () => {
        const map = onlyMap(squareRoomLumps([], { exitSpecial: 11 }));
        expect(parseLinedefs(map)[1]).toEqual({
            v1: 1,
            v2: 2,
            flags: 1,
            special: 11,
            tag: 0,
            right: 1,
            left: 0xffff,
        });
    });

    it('throws on a lump that is not a whole number of records', () => {
        const lumps = squareRoomLumps([]).map(l =>
            l.name === 'THINGS' ? { ...l, data: Buffer.alloc(11) } : l,
        );
        expect(() => parseThings(onlyMap(lumps))).toThrow(/THINGS is 11 bytes/);
    });

    it('throws on a linedef pointing at a missing vertex', () => {
        const lumps = squareRoomLumps([]).map(l =>
            l.name === 'VERTEXES'
                ? {
                      ...l,
                      data: int16s([
                          [0, 0],
                          [0, 256],
                          [256, 256],
                      ]),
                  }
                : l,
        );
        expect(() => readLevel(onlyMap(lumps))).toThrow(/linedef 2 refers to #3/);
    });
});

describe('unsupportedReason', () => {
    it('names Hexen, UDMF and the extended-node formats it cannot read', () => {
        const extended = squareRoomLumps([]).map(l =>
            l.name === 'NODES' ? { ...l, data: Buffer.from('ZNOD') } : l,
        );
        expect(unsupportedReason(onlyMap(squareRoomLumps([])))).toBeUndefined();
        expect(unsupportedReason(onlyMap(extended))).toMatch(/extended nodes/);
        expect(unsupportedReason(onlyMap([...squareRoomLumps([]), { name: 'BEHAVIOR' }]))).toMatch(
            /Hexen/,
        );
        expect(() => readLevel(onlyMap(extended))).toThrow(/not supported/);
    });
});

/* Two 128×128 rooms side by side, split at x = 128 by a two-sided line and one BSP node. */
function twoRoomMap(bsp: 'vanilla' | 'xnod' = 'vanilla', editXnod = (b: Buffer) => b): WadMap {
    const vertices = [
        [0, 0],
        [0, 128],
        [128, 128],
        [256, 128],
        [256, 0],
        [128, 0],
    ];
    const linedefs = [
        [0, 1, 1, 0, 0, 0, 0xffff],
        [1, 2, 1, 0, 0, 1, 0xffff],
        [2, 5, 4, 0, 0, 2, 3],
        [5, 0, 1, 0, 0, 4, 0xffff],
        [2, 3, 1, 0, 0, 5, 0xffff],
        [3, 4, 1, 0, 0, 6, 0xffff],
        [4, 5, 1, 0, 0, 7, 0xffff],
    ];
    /* seg: v1, v2, angle, linedef, direction, offset; subsector 0 = west room, 1 = east room */
    const segs = [
        [0, 1, 0, 0, 0, 0],
        [1, 2, 0, 1, 0, 0],
        [2, 5, 0, 2, 0, 0],
        [5, 0, 0, 3, 0, 0],
        [5, 2, 0, 2, 1, 0],
        [2, 3, 0, 4, 0, 0],
        [3, 4, 0, 5, 0, 0],
        [4, 5, 0, 6, 0, 0],
    ];
    /* Partition from (128,128) heading south, so the west room is on its right (front) side. */
    const node = Buffer.alloc(28);
    node.writeInt16LE(128, 0);
    node.writeInt16LE(128, 2);
    node.writeInt16LE(0, 4);
    node.writeInt16LE(-128, 6);
    node.writeUInt16LE(0x8000 | 0, 24);
    node.writeUInt16LE(0x8000 | 1, 26);
    const vanillaBsp = [
        { name: 'SEGS', data: int16s(segs) },
        {
            name: 'SSECTORS',
            data: int16s([
                [4, 0],
                [4, 4],
            ]),
        },
        { name: 'NODES', data: node },
    ];
    /* the same tree as ZDBSP writes it: everything in NODES, SEGS and SSECTORS empty */
    const xnodBsp = [
        { name: 'SEGS' },
        { name: 'SSECTORS' },
        { name: 'NODES', data: editXnod(xnod(vertices.length, [4, 4], segs, node)) },
    ];
    return onlyMap([
        { name: 'E1M1' },
        { name: 'THINGS' },
        { name: 'LINEDEFS', data: int16s(linedefs, true) },
        { name: 'SIDEDEFS', data: sidedefs([0, 0, 0, 1, 0, 1, 1, 1]) },
        { name: 'VERTEXES', data: int16s(vertices) },
        ...(bsp === 'xnod' ? xnodBsp : vanillaBsp),
        {
            name: 'SECTORS',
            data: sectorRecords([
                { floor: 0, ceiling: 128 },
                { floor: 24, ceiling: 128 },
            ]),
        },
    ]);
}

/* An XNOD lump: no extra vertices, per-subsector seg counts, 11-byte segs, 32-byte nodes. */
function xnod(
    orgVerts: number,
    segCounts: number[],
    segs: number[][],
    vanillaNode: Buffer,
): Buffer {
    const parts: Buffer[] = [Buffer.from('XNOD')];
    const u32 = (n: number) => {
        const b = Buffer.alloc(4);
        b.writeUInt32LE(n);
        parts.push(b);
    };
    u32(orgVerts);
    u32(0);
    u32(segCounts.length);
    segCounts.forEach(u32);
    u32(segs.length);
    for (const [v1 = 0, v2 = 0, , linedef = 0, direction = 0] of segs) {
        const b = Buffer.alloc(11);
        b.writeUInt32LE(v1, 0);
        b.writeUInt32LE(v2, 4);
        b.writeUInt16LE(linedef, 8);
        b.writeUInt8(direction, 10);
        parts.push(b);
    }
    u32(1);
    const n = Buffer.alloc(32);
    vanillaNode.copy(n, 0, 0, 24);
    const leaf = (c: number) => (c & 0x8000 ? 0x80000000 + (c & 0x7fff) : c);
    n.writeUInt32LE(leaf(vanillaNode.readUInt16LE(24)), 24);
    n.writeUInt32LE(leaf(vanillaNode.readUInt16LE(26)), 28);
    parts.push(n);
    return Buffer.concat(parts);
}

describe('ZDoom extended nodes (XNOD)', () => {
    it('reads the same tree as the vanilla lumps', () => {
        const vanilla = readLevel(twoRoomMap());
        const extended = readLevel(twoRoomMap('xnod'));
        expect(extended.segs).toEqual(vanilla.segs);
        expect(extended.subsectorSegs).toEqual(vanilla.subsectorSegs);
        expect(extended.nodes).toEqual(vanilla.nodes);
        expect(getSectorAt(extended, 64, 64)).toBe(0);
        expect(getSectorAt(extended, 200, 64)).toBe(1);
    });

    it('refuses a lump that ends early, has trailing bytes, or miscounts its segs', () => {
        const read = (edit: (b: Buffer) => Buffer) => () => readLevel(twoRoomMap('xnod', edit));
        expect(read(b => b.subarray(0, b.length - 1))).toThrow(/ends early/);
        expect(read(b => Buffer.concat([b, Buffer.alloc(1)]))).toThrow(/after the last node/);
        /* the first subsector's seg count: after magic, two vertex counts, the subsector count */
        const FIRST_COUNT = 16;
        expect(
            read(b => {
                b.writeUInt32LE(5, FIRST_COUNT);
                return b;
            }),
        ).toThrow(/hold 9 segs, but 8 follow/);
    });
});

describe('getFloor', () => {
    it("reads a sector's floor and throws on a sector the level lacks", () => {
        const level = readLevel(twoRoomMap());
        expect(getFloor(level, 0)).toBe(level.sectors[0]?.floor);
        expect(() => getFloor(level, level.sectors.length)).toThrow(/no sector #2/);
    });
});

describe('getSectorAt', () => {
    it('walks the BSP like R_PointInSubsector', () => {
        const level = readLevel(twoRoomMap());
        expect(getSectorAt(level, 64, 64)).toBe(0);
        expect(getSectorAt(level, 200, 64)).toBe(1);
    });

    it('uses subsector 0 when a map has no nodes', () => {
        expect(getSectorAt(readLevel(onlyMap(squareRoomLumps([]))), 10, 10)).toBe(0);
    });
});
