/* A sector's floor cut into triangles, for the 3D mesh and the shaded floorplan's heights. */
import earcut from 'earcut';
import type { Vertex } from './level.js';
import { edgesToLoops, type Edge } from './sectors.js';

const signedArea = (loop: Vertex[]): number =>
    loop.reduce((sum, a, i) => {
        const b = loop[(i + 1) % loop.length] ?? a;
        return sum + (a.x * b.y - b.x * a.y);
    }, 0) / 2;

function contains(loop: Vertex[], p: Vertex): boolean {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i];
        const b = loop[j];
        if (!a || !b) continue;
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
            inside = !inside;
    }
    return inside;
}

/* A hole's corners may lie on the boundary it is cut from; the middle of its side doesn't. */
function firstMidpoint([a, b]: Vertex[]): Vertex | undefined {
    return a && b && { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * A sector's floor as triangles, three vertices each. Sector edges run with the sector on their
 * right, so its outer boundaries wind clockwise (negative area) and the boundaries of holes in it
 * (pillars) anticlockwise. A hole is cut from the smallest outer boundary round it: a sector can
 * lie inside its own hole (rings round a fountain), and the hole of the inner piece isn't the
 * outer's.
 */
export function floorTriangles(edges: Edge[]): Vertex[] {
    const loops = edgesToLoops(edges);
    const outers = loops.filter(l => signedArea(l) < 0);
    const smallestFirst = [...outers].sort((a, b) => signedArea(b) - signedArea(a));
    const holes = loops.filter(l => signedArea(l) > 0);
    const outerOf = new Map(
        holes.map(h => {
            const inside = firstMidpoint(h);
            return [h, inside && smallestFirst.find(o => contains(o, inside))] as const;
        }),
    );
    const out: Vertex[] = [];
    for (const outer of outers) {
        const inner = holes.filter(h => outerOf.get(h) === outer);
        const ring = [outer, ...inner];
        const flat = ring.flatMap(l => l.flatMap(v => [v.x, v.y]));
        const holeStarts: number[] = [];
        let n = outer.length;
        for (const h of inner) {
            holeStarts.push(n);
            n += h.length;
        }
        const all = ring.flat();
        for (const i of earcut(flat, holeStarts)) {
            const v = all[i];
            if (v) out.push(v);
        }
    }
    return out;
}
