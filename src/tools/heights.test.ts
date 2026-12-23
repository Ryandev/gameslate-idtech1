import { decodeHeights } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { HEIGHTS_REACH, shadedFloors } from './heights.js';
import { readLevel, type Level, type Vertex } from './level.js';
import { sectorEdges } from './sectors.js';
import { ML_DONTDRAW, ML_SECRET } from './specials.js';
import { levelToDrawing, projectionAffine, projectionFor } from './svg.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

const FLAT_WALL = '#38bdf8';
/* what the app draws a wall near the player's height in (its HEIGHT_WALL) */
const SHADED_WALL = '#c8cedb';

function twoRooms(...args: Parameters<typeof twoRoomsLumps>): Level {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps(...args)), 'test'));
    if (!map) throw new Error('no map');
    return readLevel(map);
}

/* the level's drawing, its heights read back in map units */
function shadedMap(level: Level) {
    const p = projectionFor(level.vertices);
    const drawing = levelToDrawing(level, sectorEdges(level), p);
    if (!drawing.heights) throw new Error('no heights');
    const { triangles, walls } = decodeHeights(drawing.heights.data);
    const [a, , tx, , d, ty] = projectionAffine(p);
    const toMap = (u = NaN, v = NaN): Vertex => ({
        /* + 0: never -0 */
        x: Math.round((u - tx) / a) + 0,
        y: Math.round((v - ty) / d) + 0,
    });
    const rows = (all: Float32Array, size: number) =>
        Array.from({ length: all.length / size }, (_, i) => [
            ...all.subarray(i * size, (i + 1) * size),
        ]);
    return {
        drawing,
        corners: rows(triangles, 3).map(([u, v, height]) => ({ ...toMap(u, v), height })),
        walls: rows(walls, 6).map(([u1, v1, u2, v2, bottom, top]) => ({
            from: toMap(u1, v1),
            to: toMap(u2, v2),
            bottom,
            top,
        })),
    };
}

/* the rooms meet at x = 128: the west one's floor is at 0, the east one's as the test says */
const heightsOf = (map: ReturnType<typeof shadedMap>) => ({
    west: [...new Set(map.corners.filter(c => c.x < 128).map(c => c.height))],
    east: [...new Set(map.corners.filter(c => c.x > 128).map(c => c.height))],
});

const alongMiddle = (w: { from: Vertex; to: Vertex }) => w.from.x === 128 && w.to.x === 128;

describe('DOOM-28: a level hands the app its floors and walls with their heights', () => {
    it("shades each room's floor at its own height, in the drawing's frame", () => {
        const map = shadedMap(twoRooms({ floor: 24 }));
        expect(heightsOf(map)).toEqual({ west: [0], east: [24] });
        const corner = (c: Vertex) => `${c.x},${c.y}`;
        expect(new Set(map.corners.map(corner))).toEqual(
            new Set(['0,0', '0,128', '128,128', '128,0', '256,128', '256,0']),
        );
        expect(map.drawing.heights?.reach).toBe(HEIGHTS_REACH);
    });

    it("stands each wall from its room's floor to its ceiling, and no step as a wall", () => {
        const { walls } = shadedMap(twoRooms({ floor: 24, ceiling: 160 }));
        const span = (x: number) => walls.find(w => w.from.x === x && w.to.x === x);
        expect(walls).toHaveLength(6);
        expect(span(0)).toMatchObject({ bottom: 0, top: 128 });
        expect(span(256)).toMatchObject({ bottom: 24, top: 160 });
        expect(walls.filter(alongMiddle)).toEqual([]);
    });

    it('marks only the plain floors and the walls, and draws every other line over them', () => {
        const { layers } = shadedMap(twoRooms({ floor: 24 }, { special: 26 })).drawing;
        expect(layers.filter(l => l.ground).map(l => l.fill)).toEqual(['#13263e']);
        expect(layers.filter(l => l.walls).map(l => l.stroke)).toEqual([FLAT_WALL]);
        /* the app draws what is listed after the ground over it */
        const ground = layers.findIndex(l => l.ground);
        const blueDoor = layers.findIndex(l => l.stroke === '#60a5fa');
        expect(blueDoor).toBeGreaterThan(ground);
        expect(layers[blueDoor]).not.toHaveProperty('walls');
    });

    it('leaves the map flat when the level has more walls than the app takes', () => {
        const level = twoRooms({ floor: 24 });
        const [first] = level.linedefs;
        if (!first) throw new Error('no lines');
        const many = { ...level, linedefs: [...level.linedefs, ...Array(100_000).fill(first)] };
        /* the edges are the level's own: only the walls are too many */
        const drawing = levelToDrawing(many, sectorEdges(level), projectionFor(level.vertices));
        expect(drawing.heights).toBeUndefined();
        expect(drawing.layers.some(l => l.ground ?? l.walls)).toBe(false);
        expect(drawing.layers.some(l => l.stroke === SHADED_WALL)).toBe(false);
        expect(drawing.layers.some(l => l.stroke === FLAT_WALL)).toBe(true);
    });
});

describe("DOOM-29: a door or a lift is shaded at the level's starting height, never as a pit", () => {
    it.each([
        ['a shut door level with the room', { floor: 0, ceiling: 0 }, 0],
        ['a shut one sunk below the room beside it', { floor: -64, ceiling: -64 }, 0],
        ['a shut one standing above it', { floor: 72, ceiling: 72 }, 72],
        ['an open pit', { floor: -64, ceiling: 128 }, -64],
        ['a lift resting up', { floor: 96, ceiling: 160 }, 96],
    ])('%s', (_, east, height) => {
        expect(shadedFloors(twoRooms(east))).toEqual([0, height]);
        expect(heightsOf(shadedMap(twoRooms(east))).east).toEqual([height]);
    });

    it('takes the lower of the two floors a shut one stands between', () => {
        const level = twoRooms({ floor: -64, ceiling: -64 });
        const [line] = level.linedefs;
        if (!line) throw new Error('no lines');
        /* a third room, its floor at 32, on the far side of the shut one (sector 1) */
        const sides = level.sideSectors.length;
        const between = {
            ...level,
            sectors: [...level.sectors, { floor: 32, ceiling: 128, special: 0, tag: 0 }],
            sideSectors: [...level.sideSectors, 1, 2],
            linedefs: [...level.linedefs, { ...line, right: sides, left: sides + 1 }],
        };
        expect(shadedFloors(between)).toEqual([0, 0, 32]);
    });

    it('takes the lowest floor beside a shut one, whichever side its line faces', () => {
        for (const flip of [false, true]) {
            const level = twoRooms({ floor: -64, ceiling: -64 }, { flip });
            expect(shadedFloors(level)).toEqual([0, 0]);
        }
    });
});

describe("DOOM-30: the shaded map gives away no more than the game's own automap", () => {
    it('draws a line posing as a wall as every wall is, near the player and far', () => {
        const { drawing, walls } = shadedMap(
            twoRooms({ floor: -64, ceiling: 160 }, { flags: ML_SECRET | 4, special: 1 }),
        );
        /* near: the app's own line, over both rooms' heights */
        expect(walls.filter(alongMiddle)).toEqual([
            { from: { x: 128, y: 128 }, to: { x: 128, y: 0 }, bottom: -64, top: 160 },
        ]);
        /* far: one faint layer holds it and the real walls alike, over the ground */
        const flat = drawing.layers.find(l => l.walls);
        const faint = drawing.layers.filter(l => l.stroke === SHADED_WALL);
        expect(faint.map(l => l.paths)).toEqual([flat?.paths]);
        expect(flat?.paths.join('').match(/M/g)).toHaveLength(7);
        expect(faint[0]).not.toHaveProperty('walls');
        const at = (find: (l: (typeof drawing.layers)[number]) => boolean) =>
            drawing.layers.findIndex(find);
        expect(at(l => l.stroke === SHADED_WALL)).toBeGreaterThan(at(l => l.ground === true));
        /* under the flat map's own walls, which cover it where the ground isn't shaded */
        expect(at(l => l.walls === true)).toBeGreaterThan(at(l => l.stroke === SHADED_WALL));
    });

    it('leaves out a room whose every line the automap hides', () => {
        const level = twoRooms({ floor: 24 }, { flags: ML_DONTDRAW | 4 });
        const hidden = {
            ...level,
            linedefs: level.linedefs.map(l =>
                level.sideSectors[l.right] === 1 ? { ...l, flags: l.flags | ML_DONTDRAW } : l,
            ),
        };
        const map = shadedMap(hidden);
        expect(heightsOf(map)).toEqual({ west: [0], east: [] });
        expect(map.walls).toHaveLength(3);
    });
});
