import { describe, expect, it } from 'vitest';
import { floorTriangles } from './floor-triangles.js';
import type { Vertex } from './level.js';

type Point = readonly [number, number];

/* a square's corners as a sector's outer boundary runs: clockwise, y up */
const square = (centre: number, half: number): Point[] => [
    [centre - half, centre - half],
    [centre - half, centre + half],
    [centre + half, centre + half],
    [centre + half, centre - half],
];
const hole = (points: Point[]) => [...points].reverse();

const edgesOf = (...loops: Point[][]) =>
    loops.flatMap(loop => {
        const vertices = loop.map(([x, y]): Vertex => ({ x, y }));
        return vertices.map((from, i) => ({
            from,
            to: vertices[(i + 1) % vertices.length] ?? from,
        }));
    });

function trianglesOf(corners: Vertex[]): [Vertex, Vertex, Vertex][] {
    expect(corners.length % 3).toBe(0);
    return corners.flatMap((a, i): [Vertex, Vertex, Vertex][] => {
        const b = corners[i + 1];
        const c = corners[i + 2];
        return i % 3 === 0 && b && c ? [[a, b, c]] : [];
    });
}

const turn = (a: Vertex, b: Vertex, p: { x: number; y: number }) =>
    Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));

/* how many triangles lie over a point; the points tested are on no edge */
const coverAt = (corners: Vertex[], [x, y]: Point) =>
    trianglesOf(corners).filter(
        ([a, b, c]) => Math.abs(turn(a, b, { x, y }) + turn(b, c, { x, y }) + turn(c, a, { x, y })) === 3,
    ).length;

describe("DOOM-28: a sector's floor is covered once, and its holes not at all", () => {
    it('with a ring inside its own hole (a fountain round a statue)', () => {
        const ring = floorTriangles(
            edgesOf(square(50, 50), hole(square(50, 40)), square(50, 30), hole(square(50, 10))),
        );
        /* from the middle out: the inner hole, the inner ring, the outer hole, the outer ring */
        expect(
            [51, 73, 87, 97].map(x => coverAt(ring, [x, 50.5])),
        ).toEqual([0, 1, 0, 1]);
        /* and no piece twice, or past the outline: 100² - 80² + 60² - 20² */
        const area = trianglesOf(ring).reduce(
            (sum, [a, b, c]) =>
                sum + Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2,
            0,
        );
        expect(area).toBeCloseTo(6800);
    });

    it("with a hole whose corners touch the sector's outline", () => {
        const diamond: Point[] = [
            [0, 50],
            [50, 100],
            [100, 50],
            [50, 0],
        ];
        /* the outline has a corner where each of the hole's meets it */
        const outline: Point[] = [
            [0, 0],
            [0, 50],
            [0, 100],
            [50, 100],
            [100, 100],
            [100, 50],
            [100, 0],
            [50, 0],
        ];
        /* whichever corner the hole's loop starts from */
        for (const start of diamond.keys()) {
            const turned = [...diamond.slice(start), ...diamond.slice(0, start)];
            const corners = floorTriangles(edgesOf(outline, hole(turned)));
            const at = (x: number, y: number) => coverAt(corners, [x, y]);
            expect([at(51, 53), at(5, 7), at(6, 95), at(95, 93), at(94, 5)]).toEqual([
                0, 1, 1, 1, 1,
            ]);
        }
    });
});
