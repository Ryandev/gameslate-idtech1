/* Doom-format (vanilla/Boom) map lumps → typed records, plus the engine's point → sector lookup. */
import type { Bytes } from '@mabelguide/sdk';
import type { WadMap } from './wad.js';

const THING_BYTES = 10;
const LINEDEF_BYTES = 14;
const SIDEDEF_BYTES = 30;
const VERTEX_BYTES = 4;
const SECTOR_BYTES = 26;
const SEG_BYTES = 12;
const SUBSECTOR_BYTES = 4;
const NODE_BYTES = 28;

/** Linedef sidedef index meaning "no side". */
export const NO_SIDE = 0xffff;
/* A vanilla node child with this bit set is a subsector. */
const VANILLA_LEAF_BIT = 0x8000;
/* Node children are kept as extended nodes store them: this bit (u32) marks a subsector. */
const LEAF_BIT = 0x80000000;
const isLeaf = (child: number) => child >= LEAF_BIT;
const childIndex = (child: number) => (isLeaf(child) ? child - LEAF_BIT : child);

export interface Thing {
    x: number;
    y: number;
    angle: number;
    type: number;
    flags: number;
}

export interface Linedef {
    v1: number;
    v2: number;
    flags: number;
    special: number;
    tag: number;
    right: number;
    left: number;
}

export interface Vertex {
    x: number;
    y: number;
}

export interface Sector {
    floor: number;
    ceiling: number;
    special: number;
    tag: number;
}

interface Seg {
    linedef: number;
    /** 0: on the linedef's right (front) side, 1: on its left (back) side. */
    direction: number;
}

interface Node {
    x: number;
    y: number;
    dx: number;
    dy: number;
    /** children: a node index, or `LEAF_BIT` + a subsector index */
    right: number;
    left: number;
}

export interface Level {
    name: string;
    things: Thing[];
    linedefs: Linedef[];
    /** Sector index of each sidedef (the only sidedef field the floorplan needs). */
    sideSectors: number[];
    vertices: Vertex[];
    sectors: Sector[];
    segs: Seg[];
    /** First seg of each subsector. */
    subsectorSegs: number[];
    nodes: Node[];
}

function getLump(map: WadMap, name: string): Bytes {
    const lump = map.lumps.get(name)?.data;
    if (!lump) throw new Error(`${map.name}: missing ${name} lump`);
    return lump;
}

function readRecords<T>(
    map: WadMap,
    name: string,
    size: number,
    read: (lump: Bytes, off: number) => T,
): T[] {
    const lump = getLump(map, name);
    if (lump.length % size !== 0) {
        throw new Error(`${map.name}: ${name} is ${lump.length} bytes, not a multiple of ${size}`);
    }
    const records: T[] = [];
    for (let off = 0; off < lump.length; off += size) records.push(read(lump, off));
    return records;
}

export function parseThings(map: WadMap): Thing[] {
    return readRecords(map, 'THINGS', THING_BYTES, (b, o) => ({
        x: b.readInt16LE(o),
        y: b.readInt16LE(o + 2),
        angle: b.readUInt16LE(o + 4),
        type: b.readUInt16LE(o + 6),
        flags: b.readUInt16LE(o + 8),
    }));
}

export function parseLinedefs(map: WadMap): Linedef[] {
    return readRecords(map, 'LINEDEFS', LINEDEF_BYTES, (b, o) => ({
        v1: b.readUInt16LE(o),
        v2: b.readUInt16LE(o + 2),
        flags: b.readUInt16LE(o + 4),
        special: b.readUInt16LE(o + 6),
        tag: b.readUInt16LE(o + 8),
        right: b.readUInt16LE(o + 10),
        left: b.readUInt16LE(o + 12),
    }));
}

/* A sidedef's sector sits after offsets (2×i16) and three 8-byte texture names. */
const SIDEDEF_SECTOR_OFFSET = 28;

export function parseSideSectors(map: WadMap): number[] {
    return readRecords(map, 'SIDEDEFS', SIDEDEF_BYTES, (b, o) =>
        b.readUInt16LE(o + SIDEDEF_SECTOR_OFFSET),
    );
}

export function parseVertexes(map: WadMap): Vertex[] {
    return readRecords(map, 'VERTEXES', VERTEX_BYTES, (b, o) => ({
        x: b.readInt16LE(o),
        y: b.readInt16LE(o + 2),
    }));
}

export function parseSectors(map: WadMap): Sector[] {
    /* floor, ceiling (i16), two 8-byte flat names, light (i16), special, tag */
    return readRecords(map, 'SECTORS', SECTOR_BYTES, (b, o) => ({
        floor: b.readInt16LE(o),
        ceiling: b.readInt16LE(o + 2),
        special: b.readUInt16LE(o + 22),
        tag: b.readUInt16LE(o + 24),
    }));
}

function parseSegs(map: WadMap): Seg[] {
    return readRecords(map, 'SEGS', SEG_BYTES, (b, o) => ({
        linedef: b.readUInt16LE(o + 6),
        direction: b.readInt16LE(o + 8),
    }));
}

function parseSubsectorSegs(map: WadMap): number[] {
    return readRecords(map, 'SSECTORS', SUBSECTOR_BYTES, (b, o) => b.readUInt16LE(o + 2));
}

/* Ports' compressed/extended node formats start with a magic instead of vanilla records. */
const EXTENDED_NODE_MAGICS = ['XNOD', 'ZNOD', 'XGLN', 'ZGLN', 'XGL2', 'ZGL2', 'XGL3', 'ZGL3'];
/* ZDoom's uncompressed extended nodes (what ZDBSP writes for maps past vanilla's limits). */
const XNOD = 'XNOD';

function nodesMagic(map: WadMap): string {
    return map.lumps.get('NODES')?.data.subarray(0, 4).toString('latin1') ?? '';
}

/** Why this map can't be read yet (a format this reader doesn't handle), or undefined. */
export function unsupportedReason(map: WadMap): string | undefined {
    if (map.format === 'hexen') return 'Hexen-format map (BEHAVIOR lump)';
    if (map.format === 'udmf') return 'UDMF map (TEXTMAP lump)';
    const magic = nodesMagic(map);
    return magic !== XNOD && EXTENDED_NODE_MAGICS.includes(magic)
        ? `extended nodes (${magic})`
        : undefined;
}

const vanillaChild = (c: number) => (c & VANILLA_LEAF_BIT ? LEAF_BIT + (c & ~VANILLA_LEAF_BIT) : c);

function parseNodes(map: WadMap): Node[] {
    /* After x, y, dx, dy come two 8-byte bounding boxes, then the children. */
    return readRecords(map, 'NODES', NODE_BYTES, (b, o) => ({
        x: b.readInt16LE(o),
        y: b.readInt16LE(o + 2),
        dx: b.readInt16LE(o + 4),
        dy: b.readInt16LE(o + 6),
        right: vanillaChild(b.readUInt16LE(o + 24)),
        left: vanillaChild(b.readUInt16LE(o + 26)),
    }));
}

type BspTree = Pick<Level, 'segs' | 'subsectorSegs' | 'nodes'>;

/* XNOD record sizes: a new vertex is two 16.16 fixed values; a seg is v1, v2 (u32), linedef
 * (u16), side (u8); a node is x, y, dx, dy, two bounding boxes (12 × i16), two u32 children. */
const XNOD_VERTEX_BYTES = 8;
const XNOD_SEG_BYTES = 11;
const XNOD_NODE_BYTES = 32;
const XNOD_NODE_CHILDREN = 24;

/** A cursor over one lump that refuses to read past its end. */
class LumpReader {
    private off = 0;
    constructor(
        private readonly lump: Bytes,
        private readonly where: string,
    ) {}

    skip(bytes: number): number {
        const at = this.off;
        if (at + bytes > this.lump.length) throw new Error(`${this.where}: ends early`);
        this.off += bytes;
        return at;
    }

    u32(): number {
        return this.lump.readUInt32LE(this.skip(4));
    }

    get atEnd(): boolean {
        return this.off === this.lump.length;
    }
}

/**
 * ZDoom extended nodes (XNOD): the whole BSP in the NODES lump, with 32-bit counts and indices.
 * Layout as ZDoom's P_LoadZNodes reads it, checked against Legacy of Rust MAP13 (every count and
 * reference agrees and the lump ends on its last node). The extra vertices are skipped: segs here
 * keep only their linedef and side.
 */
function parseExtendedNodes(map: WadMap): BspTree {
    const where = `${map.name}: NODES (${XNOD})`;
    const lump = getLump(map, 'NODES');
    const r = new LumpReader(lump, where);
    r.skip(XNOD.length);
    r.u32(); /* vertices already in VERTEXES */
    r.skip(r.u32() * XNOD_VERTEX_BYTES);
    const subsectorCount = r.u32();
    const subsectorSegs: number[] = [];
    let firstSeg = 0;
    for (let i = 0; i < subsectorCount; i++) {
        subsectorSegs.push(firstSeg);
        firstSeg += r.u32();
    }
    const segCount = r.u32();
    if (segCount !== firstSeg) {
        throw new Error(`${where}: subsectors hold ${firstSeg} segs, but ${segCount} follow`);
    }
    const segs: Seg[] = [];
    for (let i = 0; i < segCount; i++) {
        const o = r.skip(XNOD_SEG_BYTES);
        segs.push({ linedef: lump.readUInt16LE(o + 8), direction: lump.readUInt8(o + 10) });
    }
    const nodeCount = r.u32();
    const nodes: Node[] = [];
    for (let i = 0; i < nodeCount; i++) {
        const o = r.skip(XNOD_NODE_BYTES);
        nodes.push({
            x: lump.readInt16LE(o),
            y: lump.readInt16LE(o + 2),
            dx: lump.readInt16LE(o + 4),
            dy: lump.readInt16LE(o + 6),
            right: lump.readUInt32LE(o + XNOD_NODE_CHILDREN),
            left: lump.readUInt32LE(o + XNOD_NODE_CHILDREN + 4),
        });
    }
    if (!r.atEnd) throw new Error(`${where}: has bytes after the last node`);
    return { segs, subsectorSegs, nodes };
}

function parseBspTree(map: WadMap): BspTree {
    if (nodesMagic(map) === XNOD) return parseExtendedNodes(map);
    return { segs: parseSegs(map), subsectorSegs: parseSubsectorSegs(map), nodes: parseNodes(map) };
}

function checkIndex(map: string, what: string, index: number, count: number): void {
    if (index >= count) throw new Error(`${map}: ${what} refers to #${index}, only ${count} exist`);
}

function checkReferences(level: Level): void {
    const { name, linedefs, vertices, sideSectors, sectors, segs, subsectorSegs, nodes } = level;
    linedefs.forEach((l, i) => {
        checkIndex(name, `linedef ${i}`, Math.max(l.v1, l.v2), vertices.length);
        checkIndex(name, `linedef ${i} right side`, l.right, sideSectors.length);
        if (l.left !== NO_SIDE)
            checkIndex(name, `linedef ${i} left side`, l.left, sideSectors.length);
    });
    sideSectors.forEach((s, i) => checkIndex(name, `sidedef ${i}`, s, sectors.length));
    segs.forEach((s, i) => checkIndex(name, `seg ${i}`, s.linedef, linedefs.length));
    subsectorSegs.forEach((s, i) => checkIndex(name, `subsector ${i}`, s, segs.length));
    nodes.forEach((n, i) => {
        for (const child of [n.right, n.left]) {
            const count = isLeaf(child) ? subsectorSegs.length : nodes.length;
            checkIndex(name, `node ${i}`, childIndex(child), count);
        }
    });
}

/** All records of a Doom-format map, with every cross-reference checked. */
export function readLevel(map: WadMap): Level {
    const unsupported = unsupportedReason(map);
    if (unsupported) throw new Error(`${map.name}: ${unsupported} is not supported yet`);
    const level: Level = {
        name: map.name,
        things: parseThings(map),
        linedefs: parseLinedefs(map),
        sideSectors: parseSideSectors(map),
        vertices: parseVertexes(map),
        sectors: parseSectors(map),
        ...parseBspTree(map),
    };
    checkReferences(level);
    return level;
}

/** R_PointOnSide: true when the point is on the node's left (back) side. */
function isOnLeft(node: Node, x: number, y: number): boolean {
    if (node.dx === 0) return x <= node.x ? node.dy > 0 : node.dy < 0;
    if (node.dy === 0) return y <= node.y ? node.dx < 0 : node.dx > 0;
    return (y - node.y) * node.dx >= node.dy * (x - node.x);
}

/** Sector a sidedef of this linedef faces: side 0 is the right (front), 1 the left (back). */
export function sideSector(level: Level, linedef: Linedef, side: number): number | undefined {
    const sidedef = side === 0 ? linedef.right : linedef.left;
    return sidedef === NO_SIDE ? undefined : level.sideSectors[sidedef];
}

/** A sector by index; throws on an index the level doesn't have (readLevel checks every
 * reference, so only a hand-built level can miss). */
export function getSector(level: Level, index: number): Sector {
    const sector = level.sectors[index];
    if (!sector) throw new Error(`${level.name}: no sector #${index}`);
    return sector;
}

/** R_PointInSubsector, then the sector of the subsector's first seg: what the engine does. */
export function getSectorAt(level: Level, x: number, y: number): number {
    let subsector = 0;
    if (level.nodes.length > 0) {
        let child = level.nodes.length - 1;
        for (let node = level.nodes[child]; node; node = level.nodes[child]) {
            child = isOnLeft(node, x, y) ? node.left : node.right;
            if (isLeaf(child)) break;
        }
        subsector = childIndex(child);
    }
    const seg = level.segs[level.subsectorSegs[subsector] ?? -1];
    const linedef = seg && level.linedefs[seg.linedef];
    const sector = linedef && sideSector(level, linedef, seg.direction);
    if (sector === undefined) throw new Error(`${level.name}: no sector at (${x}, ${y})`);
    return sector;
}
