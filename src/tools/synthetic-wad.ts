/* Test helper: assembles tiny WADs in memory, so tests need neither DOOM.WAD nor Freedoom. */

export interface LumpSpec {
    name: string;
    data?: Buffer;
}

export function buildWad(lumps: LumpSpec[], kind: 'IWAD' | 'PWAD' = 'PWAD'): Buffer {
    const header = Buffer.alloc(12);
    const datas = lumps.map(l => l.data ?? Buffer.alloc(0));
    const dataBytes = datas.reduce((n, d) => n + d.length, 0);
    header.write(kind, 0, 'latin1');
    header.writeInt32LE(lumps.length, 4);
    header.writeInt32LE(12 + dataBytes, 8);
    const dir = Buffer.alloc(16 * lumps.length);
    let off = 12;
    lumps.forEach((l, i) => {
        const size = datas[i]?.length ?? 0;
        dir.writeInt32LE(off, i * 16);
        dir.writeInt32LE(size, i * 16 + 4);
        dir.write(l.name, i * 16 + 8, 'latin1');
        off += size;
    });
    return Buffer.concat([header, ...datas, dir]);
}

/** Packs records of little-endian 16-bit fields, signed unless `unsigned`. */
export function int16s(records: number[][], unsigned = false): Buffer {
    const buf = Buffer.alloc(records.flat().length * 2);
    records
        .flat()
        .forEach((v, i) => (unsigned ? buf.writeUInt16LE(v, i * 2) : buf.writeInt16LE(v, i * 2)));
    return buf;
}

export interface RoomThing {
    x: number;
    y: number;
    type: number;
    flags?: number;
}

/** SIDEDEFS: offsets and texture names don't matter to the floorplan, only the sector. */
export function sidedefs(sectors: number[]): Buffer {
    const buf = Buffer.alloc(30 * sectors.length);
    sectors.forEach((s, i) => buf.writeUInt16LE(s, i * 30 + 28));
    return buf;
}

/** SECTORS: floor, ceiling, special (flat names and light left blank). */
export function sectorRecords(
    sectors: { floor: number; ceiling: number; special?: number; tag?: number }[],
): Buffer {
    const buf = Buffer.alloc(26 * sectors.length);
    sectors.forEach((s, i) => {
        buf.writeInt16LE(s.floor, i * 26);
        buf.writeInt16LE(s.ceiling, i * 26 + 2);
        buf.writeUInt16LE(s.special ?? 0, i * 26 + 22);
        buf.writeUInt16LE(s.tag ?? 0, i * 26 + 24);
    });
    return buf;
}

/**
 * One square sector, 256 units a side from (0,0), with the given things. Lines run clockwise so
 * their right (front) sides face in; no nodes, so the whole map is subsector 0.
 */
export function squareRoomLumps(
    things: RoomThing[],
    opts: { special?: number; exitSpecial?: number } = {},
): LumpSpec[] {
    const linedefs = [
        [0, 1, 0x1, 0, 0, 0, 0xffff],
        [1, 2, 0x1, opts.exitSpecial ?? 0, 0, 1, 0xffff],
        [2, 3, 0x1, 0, 0, 2, 0xffff],
        [3, 0, 0x1, 0, 0, 3, 0xffff],
    ];
    return [
        { name: 'MAP01' },
        { name: 'THINGS', data: int16s(things.map(t => [t.x, t.y, 0, t.type, t.flags ?? 7])) },
        { name: 'LINEDEFS', data: int16s(linedefs, true) },
        { name: 'SIDEDEFS', data: sidedefs([0, 0, 0, 0]) },
        {
            name: 'VERTEXES',
            data: int16s([
                [0, 0],
                [0, 256],
                [256, 256],
                [256, 0],
            ]),
        },
        {
            name: 'SEGS',
            data: int16s([
                [0, 1, 0, 0, 0, 0],
                [1, 2, 0, 1, 0, 0],
                [2, 3, 0, 2, 0, 0],
                [3, 0, 0, 3, 0, 0],
            ]),
        },
        { name: 'SSECTORS', data: int16s([[4, 0]]) },
        { name: 'NODES' },
        {
            name: 'SECTORS',
            data: sectorRecords([{ floor: 16, ceiling: 128, special: opts.special }]),
        },
        { name: 'REJECT' },
        { name: 'BLOCKMAP' },
    ];
}

/*
 * Two rooms side by side, 0–128 and 128–256 along x, joined by one two-sided line at x=128.
 * The east room's floor height and the line's special/flags (and which way it faces) vary per test; `extra` adds things
 * (after the player start, so the first is thing 1) and a special on the west room's west wall
 * (a switch). No nodes: every point is in the west room.
 */
export function twoRoomsLumps(
    east: { floor: number; ceiling?: number; tag?: number },
    line: { flags?: number; special?: number; tag?: number; flip?: boolean } = {},
    extra: { things?: RoomThing[]; westWall?: { special: number; tag: number } } = {},
): LumpSpec[] {
    const v = [
        [0, 0],
        [0, 128],
        [128, 128],
        [128, 0],
        [256, 128],
        [256, 0],
    ];
    /* v1, v2, flags, special, tag, right side, left side */
    const linedefs = [
        [0, 1, 1, extra.westWall?.special ?? 0, extra.westWall?.tag ?? 0, 0, 0xffff],
        [1, 2, 1, 0, 0, 1, 0xffff],
        [3, 0, 1, 0, 0, 2, 0xffff],
        /* flipped, the shared line's front faces the east room */
        line.flip
            ? [3, 2, line.flags ?? 4, line.special ?? 0, line.tag ?? 0, 4, 3]
            : [2, 3, line.flags ?? 4, line.special ?? 0, line.tag ?? 0, 3, 4],
        [2, 4, 1, 0, 0, 5, 0xffff],
        [4, 5, 1, 0, 0, 6, 0xffff],
        [5, 3, 1, 0, 0, 7, 0xffff],
    ];
    const lumps: LumpSpec[] = [
        { name: 'MAP01' },
        {
            name: 'THINGS',
            data: int16s([
                [64, 64, 0, 1, 7],
                ...(extra.things ?? []).map(t => [t.x, t.y, 0, t.type, t.flags ?? 7]),
            ]),
        },
        { name: 'LINEDEFS', data: int16s(linedefs, true) },
        { name: 'SIDEDEFS', data: sidedefs([0, 0, 0, 0, 1, 1, 1, 1]) },
        { name: 'VERTEXES', data: int16s(v) },
        { name: 'SEGS', data: int16s([[0, 1, 0, 0, 0, 0]]) },
        { name: 'SSECTORS', data: int16s([[1, 0]]) },
        { name: 'NODES' },
        {
            name: 'SECTORS',
            data: sectorRecords([
                { floor: 0, ceiling: 128 },
                { floor: east.floor, ceiling: east.ceiling ?? 160, tag: east.tag },
            ]),
        },
        { name: 'REJECT' },
        { name: 'BLOCKMAP' },
    ];
    return lumps;
}

/** A picture-format lump: `width` columns of one post each, every pixel palette index `index`. */
export function pictureLump(width: number, height: number, index: number): Buffer {
    const columnBytes = height + 5;
    const head = 8 + width * 4;
    const buf = Buffer.alloc(head + width * columnBytes);
    buf.writeInt16LE(width, 0);
    buf.writeInt16LE(height, 2);
    for (let x = 0; x < width; x++) {
        const at = head + x * columnBytes;
        buf.writeUInt32LE(at, 8 + x * 4);
        buf[at + 1] = height;
        buf.fill(index, at + 3, at + 3 + height);
        buf[at + 4 + height] = 0xff;
    }
    return buf;
}

/** S_START, a sprite per name (each its own size and colour, to tell them apart), S_END. */
export function spriteLumps(names: readonly string[]): LumpSpec[] {
    return [
        { name: 'S_START' },
        ...names.map((name, i) => ({ name, data: pictureLump(2 + (i % 3), 3 + i, 1 + i) })),
        { name: 'S_END' },
    ];
}
