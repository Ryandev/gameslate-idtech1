/* Sector outlines from linedef sides: closed loops for floor fills, interior points for pins. */
import { extent } from '@mabelguide/sdk';
import { sideSector, type Level, type Vertex } from './level.js';

export interface Edge {
    from: Vertex;
    to: Vertex;
}

/**
 * Directed boundary edges of every sector. A linedef's right side runs v1→v2 and its left side
 * v2→v1, so each sector's edges chain head-to-tail. Lines with the same sector on both sides are
 * rendering tricks, not boundaries.
 */
export function sectorEdges(level: Level): Edge[][] {
    const edges: Edge[][] = level.sectors.map(() => []);
    for (const line of level.linedefs) {
        const right = sideSector(level, line, 0);
        const left = sideSector(level, line, 1);
        if (right === left) continue;
        const v1 = level.vertices[line.v1];
        const v2 = level.vertices[line.v2];
        if (!v1 || !v2) continue;
        if (right !== undefined) edges[right]?.push({ from: v1, to: v2 });
        if (left !== undefined) edges[left]?.push({ from: v2, to: v1 });
    }
    return edges;
}

const key = (v: Vertex): string => `${v.x},${v.y}`;

/**
 * Chains edges into closed loops. Keyed by coordinates so duplicate vertices still join; an
 * unclosed chain (a sloppy map) is dropped rather than drawn as a wedge.
 */
export function edgesToLoops(edges: Edge[]): Vertex[][] {
    const outgoing = new Map<string, Edge[]>();
    for (const e of edges) {
        const list = outgoing.get(key(e.from)) ?? [];
        list.push(e);
        outgoing.set(key(e.from), list);
    }
    const loops: Vertex[][] = [];
    for (const start of edges) {
        const startList = outgoing.get(key(start.from));
        if (!startList?.includes(start)) continue;
        const loop: Vertex[] = [];
        for (let e: Edge | undefined = start; e; e = outgoing.get(key(e.to))?.[0]) {
            const list = outgoing.get(key(e.from));
            list?.splice(list.indexOf(e), 1);
            loop.push(e.from);
            if (key(e.to) === key(start.from)) {
                loops.push(loop);
                break;
            }
        }
    }
    return loops;
}

/* Scanlines tried across the sector's height; off-integer so they never hit a vertex exactly. */
const SCANLINE_FRACTIONS = [0.5, 0.3, 0.7, 0.15, 0.85];
const SCANLINE_NUDGE = 0.37;

function crossingsAt(edges: Edge[], y: number): number[] {
    const xs: number[] = [];
    for (const { from, to } of edges) {
        if (from.y > y === to.y > y) continue;
        xs.push(from.x + ((y - from.y) * (to.x - from.x)) / (to.y - from.y));
    }
    return xs.sort((a, b) => a - b);
}

const roundTenth = (n: number): number => Math.round(n * 10) / 10;

/**
 * A point inside the sector: the middle of the widest inside span (even-odd) over a few
 * scanlines. Unlike a centroid, it lands inside L-shaped and ring-shaped rooms.
 */
export function interiorPoint(edges: Edge[]): Vertex | undefined {
    return widestSpanPoint(edges) ?? pieceByPiecePoint(edges);
}

/*
 * A sector made of small pieces far apart (Legacy of Rust MAP02's secret 681: a room and a
 * triangle 2,000 units apart) has every scanline across its full height miss both pieces, so each
 * closed piece is scanned over its own height instead.
 */
function pieceByPiecePoint(edges: Edge[]): Vertex | undefined {
    for (const loop of edgesToLoops(edges)) {
        const loopEdges = loop.map((from, i) => ({
            from,
            to: loop[(i + 1) % loop.length] ?? from,
        }));
        const point = widestSpanPoint(loopEdges);
        if (point) return point;
    }
    return undefined;
}

function widestSpanPoint(edges: Edge[]): Vertex | undefined {
    const ys = edges.flatMap(e => [e.from.y, e.to.y]);
    if (ys.length === 0) return undefined;
    const { min: minY, max: maxY } = extent(ys, 'sector edge y values');
    let best: { x: number; y: number; width: number } | undefined;
    for (const f of SCANLINE_FRACTIONS) {
        const y = minY + (maxY - minY) * f + SCANLINE_NUDGE;
        const xs = crossingsAt(edges, y);
        for (let i = 0; i + 1 < xs.length; i += 2) {
            const a = xs[i] ?? 0;
            const b = xs[i + 1] ?? 0;
            if (!best || b - a > best.width) best = { x: (a + b) / 2, y, width: b - a };
        }
    }
    return best && { x: roundTenth(best.x), y: roundTenth(best.y) };
}
