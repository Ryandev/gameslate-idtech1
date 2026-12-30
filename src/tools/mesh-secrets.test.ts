import fs from 'node:fs';
import path from 'node:path';
import { decodeHeights } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { packAtlas } from './atlas.js';
import { failWithoutWadUnderGolden } from './golden-run.js';
import { readLevel, type Level, type Linedef } from './level.js';
import { MeshBuilder, surfaceKeys, WHITE_KEY, type MapLooks } from './mesh.js';
import { readMesh, type MeshWall } from './read-mesh.js';
import { sectorEdges } from './sectors.js';
import { sectorsBehindSecrets } from './shown-looks.js';
import { isSecretSector, ML_DONTDRAW, ML_SECRET } from './specials.js';
import { parseSectorLooks, parseSideLooks } from './surfaces.js';
import { drawnSectors, levelToDrawing, projectionAffine, projectionFor } from './svg.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import type { Rgba } from './textures.js';
import { findMaps, readWad } from './wad.js';

/*
 * DOOM-35: the 3D map gives away nothing the Outline doesn't. Hand-made levels, then every level of
 * Freedoom's two WADs against the Outline's own drawing of it.
 */

const PURPLE = '#2e2048';
const PLAIN = '#13263e';
const TWO_SIDED = 4;
const SECRET = 9;
const tile: Rgba = { width: 2, height: 2, pixels: new Uint8Array(16).fill(255) };

function drawnMesh(looks: MapLooks) {
    const { rects } = packAtlas(new Map([...surfaceKeys(looks)].map(key => [key, tile])));
    return readMesh(new MeshBuilder(rects).build(looks), rects);
}

/*
 * A row of rooms along x, each 128 wide: sector i from x = 128i, floor texture FLOORi, its real
 * walls WALLi, the line between i and i + 1 with its own texture BETWEENi. The player starts in 0.
 */
interface Room {
    floor?: number;
    ceiling?: number;
    special?: number;
    tag?: number;
}
interface Between {
    flags?: number;
    special?: number;
    tag?: number;
    /** its front faces the east room */
    flip?: boolean;
}

function row(rooms: Room[], between: Between[]): MapLooks {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps({ floor: 0 })), 'test'));
    if (!map) throw new Error('no map');
    const base = readLevel(map);
    const linedefs: Linedef[] = [];
    const sideSectors: number[] = [];
    const sides: MapLooks['sides'][number][] = [];
    const side = (sector: number, texture: string) => {
        sideSectors.push(sector);
        sides.push({ xOffset: 0, yOffset: 0, upper: texture, lower: texture, middle: '-' });
        return sides.length - 1;
    };
    const wall = (sector: number, v1: number, v2: number) => {
        const right = side(sector, '-');
        sides[right] = { xOffset: 0, yOffset: 0, upper: '-', lower: '-', middle: `WALL${sector}` };
        linedefs.push({ v1, v2, flags: 1, special: 0, tag: 0, right, left: 0xffff });
    };
    /* vertices 2i (south) and 2i + 1 (north) at x = 128i; a sector lies right of its lines */
    rooms.forEach((_, i) => {
        wall(i, 2 * i + 1, 2 * i + 3);
        wall(i, 2 * i + 2, 2 * i);
    });
    wall(0, 0, 1);
    wall(rooms.length - 1, 2 * rooms.length + 1, 2 * rooms.length);
    between.forEach((line, i) => {
        const [south, north] = [2 * i + 2, 2 * i + 3];
        const [front, back] = line.flip ? [i + 1, i] : [i, i + 1];
        linedefs.push({
            v1: line.flip ? south : north,
            v2: line.flip ? north : south,
            flags: line.flags ?? TWO_SIDED,
            special: line.special ?? 0,
            tag: line.tag ?? 0,
            right: side(front, `BETWEEN${i}`),
            left: side(back, `BETWEEN${i}`),
        });
    });
    const level: Level = {
        ...base,
        linedefs,
        sideSectors,
        vertices: [...rooms, {}].flatMap((_, i) => [
            { x: 128 * i, y: 0 },
            { x: 128 * i, y: 128 },
        ]),
        sectors: rooms.map(r => ({ floor: 0, ceiling: 128, special: 0, tag: 0, ...r })),
        /* no nodes: every point is on the first line's right, in room 0 */
        segs: [{ linedef: 0, direction: 0 }],
        subsectorSegs: [0],
        nodes: [],
    };
    const sectors = rooms.map((_, i) => ({
        floorFlat: `FLOOR${i}`,
        ceilingFlat: 'CEIL',
        light: 200 - i * 10,
    }));
    return { level, sides, sectors };
}

/* what each room's floor is painted with, by room; a room with no floor is left out */
const floorsOf = (looks: MapLooks) => {
    const out: Record<number, string> = {};
    for (const f of drawnMesh(looks).floors) {
        const room = Math.floor(f.corners.reduce((sum, c) => sum + c.x, 0) / 3 / 128);
        out[room] = f.texture === WHITE_KEY ? f.rgb : f.texture;
    }
    return out;
};
const wallsAt = (looks: MapLooks, x: number): MeshWall[] =>
    drawnMesh(looks).walls.filter(w => w.from.x === x && w.to.x === x);

describe('DOOM-35: the 3D map gives away nothing the Outline does not', () => {
    it("draws ordinary rooms in their own textures, and a step between them in the line's", () => {
        const looks = row([{}, { floor: 24 }], [{}]);
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR1' });
        expect(wallsAt(looks, 128)).toMatchObject([{ bottom: 0, top: 24, texture: 'T:BETWEEN0' }]);
    });

    it('leaves out a room whose every line the automap hides: its floor, walls and way in', () => {
        const looks = row([{}, { floor: 24, ceiling: 96 }], [{ flags: TWO_SIDED | ML_DONTDRAW }]);
        for (const l of looks.level.linedefs)
            if (looks.level.sideSectors[l.right] === 1) l.flags |= ML_DONTDRAW;
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0' });
        const { walls } = drawnMesh(looks);
        expect(walls.every(w => w.from.x < 128 || w.to.x < 128)).toBe(true);
        expect(walls).toHaveLength(3);
    });

    it("paints a secret's floor and walls the Outline's purple, never their own textures", () => {
        const looks = row([{}, { special: SECRET, floor: 24 }], [{}]);
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0', 1: PURPLE });
        const inside = drawnMesh(looks).walls.filter(w => w.from.x > 128 || w.to.x > 128);
        expect(inside).toHaveLength(3);
        expect(new Set(inside.map(w => w.texture))).toEqual(new Set([WHITE_KEY]));
        const { floors, walls } = drawnMesh(looks);
        const isPlain = (p: { texture: string }) => p.texture === WHITE_KEY;
        expect([...floors, ...walls].filter(p => p.solid)).toEqual(
            [...floors, ...walls].filter(isPlain),
        );
        /* the step up to it is seen from the room outside, as any step is */
        expect(wallsAt(looks, 128)).toMatchObject([{ texture: 'T:BETWEEN0' }]);
    });

    it.each([
        ['posing as a wall', ML_SECRET],
        ['the automap leaves out', ML_DONTDRAW],
    ])('gives a shut door behind a line %s the floor of the room beside it', (_, flag) => {
        const door = { floor: -64, ceiling: -64 };
        const looks = row([{}, door, {}], [{ flags: TWO_SIDED | flag, special: 1 }, {}]);
        /* rooms 0 and 2 are as large: the first one's */
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR0', 2: 'F:FLOOR2' });
        /* and it is no pit (DOOM-29) */
        const heights = drawnMesh(looks).floors.flatMap(f => f.corners.map(c => c.height));
        expect(new Set(heights)).toEqual(new Set([0]));
    });

    it('never joins the two rooms a door the automap leaves out stands between', () => {
        const hidden = { flags: TWO_SIDED | ML_DONTDRAW, special: 1 };
        const looks = row([{}, { ceiling: 0 }, {}], [hidden, hidden]);
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR0', 2: 'F:FLOOR2' });
    });

    it("never paints a floor with a closet's texture, larger or not", () => {
        /* room 2: every line hidden, so the Outline leaves it out */
        const closet = (one: Room, line: Between) => {
            const looks = row([{}, one, {}], [line, { flags: TWO_SIDED | ML_DONTDRAW }]);
            for (const l of looks.level.linedefs)
                if (looks.level.sideSectors[l.right] === 2) l.flags |= ML_DONTDRAW;
            for (const v of looks.level.vertices) if (v.x === 384) v.x = 2048;
            return floorsOf(looks);
        };
        expect(closet({}, {})).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR1' });
        const door = { flags: TWO_SIDED | ML_SECRET, special: 1 };
        expect(closet({ ceiling: 0 }, door)).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR0' });
    });

    it("keeps an ordinary shut door's own floor", () => {
        const looks = row([{}, { ceiling: 0 }, {}], [{ special: 1 }, { special: 1 }]);
        expect(floorsOf(looks)[1]).toBe('F:FLOOR1');
    });

    it('gives a hidden door the floor outside it, never the one of ground behind the secret', () => {
        const hidden = { flags: TWO_SIDED | ML_SECRET, special: 1 };
        const looks = row(
            [{}, { special: SECRET }, { ceiling: 0 }, {}],
            [{}, { special: 1 }, hidden],
        );
        /* 2 and 3 are both past the secret */
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0', 1: PURPLE, 2: PLAIN, 3: PLAIN });
    });

    it.each([
        ['facing the open room', false],
        ['facing the door', true],
    ])('stands a line posing as a wall, %s, as the real wall it joins', (_, flip) => {
        const line = { flags: TWO_SIDED | ML_SECRET, special: 1, flip };
        const looks = row([{}, { floor: -8, ceiling: -8 }, {}], [line, { special: 1 }]);
        const [posing, ...more] = wallsAt(looks, 128);
        const [real] = wallsAt(looks, 0);
        expect(more).toEqual([]);
        const { bottom, top, texture, rgb } = real ?? {};
        expect(posing).toMatchObject({ bottom: 0, top: 128, texture: 'T:WALL0' });
        expect(posing).toMatchObject({ bottom, top, texture, rgb });
    });

    it.each([false, true])(
        "stands a line posing as a wall over an open way in, never in the secret's colour (flip %s)",
        flip => {
            const looks = row(
                [{}, { special: SECRET, floor: 24 }],
                [{ flags: TWO_SIDED | ML_SECRET, flip }],
            );
            expect(wallsAt(looks, 128)).toMatchObject([{ top: 128, texture: 'T:WALL0' }]);
        },
    );

    it("stands a line posing as a wall inside a secret in the secret's colour, not a jamb's", () => {
        const line = { flags: TWO_SIDED | ML_SECRET, special: 1 };
        const looks = row([{}, { ceiling: 0 }, { special: SECRET }], [line, line]);
        expect(wallsAt(looks, 256)).toMatchObject([{ texture: WHITE_KEY, top: 128 }]);
    });

    it("never takes a switch for the wall it joins, and falls back to the room's longest", () => {
        const looks = row([{}, { ceiling: 0 }], [{ flags: TWO_SIDED | ML_SECRET, special: 1 }]);
        const { level } = looks;
        const [north, south, west] = level.linedefs.filter(l => level.sideSectors[l.right] === 0);
        if (!north || !south || !west) throw new Error('no walls');
        /* the west wall in two, the shorter first, each wall's texture its own */
        const split = level.vertices.push({ x: 0, y: 32 }) - 1;
        const upper = { ...west, v1: split, right: looks.sides.length };
        west.v2 = split;
        level.linedefs.push(upper);
        level.sideSectors.push(0);
        const names = new Map([
            [north.right, 'NORTH'],
            [south.right, 'SOUTH'],
            [west.right, 'SHORT'],
            [upper.right, 'LONG'],
        ]);
        const sides = [...looks.sides, looks.sides[west.right] ?? looks.sides[0]].flatMap((s, i) =>
            s ? [{ ...s, middle: names.get(i) ?? s.middle }] : [],
        );
        const posing = () => wallsAt({ ...looks, sides }, 128).map(w => w.texture);
        expect(posing()).toEqual(['T:NORTH']);
        north.special = 23;
        expect(posing()).toEqual(['T:SOUTH']);
        south.special = 23;
        expect(posing()).toEqual(['T:LONG']);
    });

    it("never takes the wall of the secret behind it", () => {
        const looks = row([{}, { special: SECRET }], [{ flags: TWO_SIDED | ML_SECRET }]);
        const { level } = looks;
        const [north, south] = level.linedefs.filter(l => level.sideSectors[l.right] === 0);
        if (!north || !south) throw new Error('no walls');
        for (const joined of [north, south]) joined.special = 23;
        expect(wallsAt(looks, 128)).toMatchObject([{ texture: 'T:WALL0' }]);
    });

    it('starts its texture where the real wall it joins does', () => {
        const looks = row(
            [{ ceiling: 100 }, { ceiling: 0 }],
            [{ flags: TWO_SIDED | ML_SECRET, special: 1 }],
        );
        const LOWER_UNPEGGED = 0x10;
        const tops = () => [wallsAt(looks, 0)[0]?.vTop, wallsAt(looks, 128)[0]?.vTop];
        expect(tops()).toEqual([0, 0]);
        for (const l of looks.level.linedefs) if (l.left === 0xffff) l.flags |= LOWER_UNPEGGED;
        expect(tops()).toEqual([-100 / 64, -100 / 64]);
    });

    it('leaves plain the ground reached only through a secret, its walls too', () => {
        const looks = row([{}, { special: SECRET }, {}], [{}, {}]);
        expect(floorsOf(looks)).toEqual({ 0: 'F:FLOOR0', 1: PURPLE, 2: PLAIN });
        const past = drawnMesh(looks).walls.filter(w => w.from.x > 256 || w.to.x > 256);
        expect(past).toHaveLength(3);
        expect(new Set(past.map(w => w.texture))).toEqual(new Set([WHITE_KEY]));
    });

    it('paints ground a teleporter outside the secret also leads to, and not one inside it', () => {
        const looks = row([{}, { special: SECRET }, {}], [{}, {}]);
        const { level } = looks;
        const landing = { x: 300, y: 64, angle: 0, type: 14, flags: 7 };
        /* a node splitting the level at x = 256, room 2 on its right */
        const east = level.linedefs.findIndex(l => level.sideSectors[l.right] === 2);
        const split: Level = {
            ...level,
            things: [...level.things, landing],
            sectors: level.sectors.map((s, i) => ({ ...s, tag: i === 2 ? 7 : 0 })),
            segs: [...level.segs, { linedef: east, direction: 0 }],
            subsectorSegs: [0, 1],
            nodes: [{ x: 256, y: 0, dx: 0, dy: 1, left: 0x80000000, right: 0x80000001 }],
        };
        const withLine = (sector: number, special = 97): Level => ({
            ...split,
            linedefs: split.linedefs.map((l, i) =>
                i === split.linedefs.findIndex(o => split.sideSectors[o.right] === sector)
                    ? { ...l, special, tag: 7 }
                    : l,
            ),
        });
        expect(sectorsBehindSecrets(split)).toEqual(new Set([2]));
        expect(sectorsBehindSecrets(withLine(0))).toEqual(new Set());
        expect(sectorsBehindSecrets(withLine(1))).toEqual(new Set([2]));
        /* Boom's, switches and silent ones too; never one that takes monsters alone */
        for (const special of [39, 174, 195, 207, 208, 209, 210])
            expect(sectorsBehindSecrets(withLine(0, special)), `${special}`).toEqual(new Set());
        for (const special of [125, 126, 268, 269])
            expect(sectorsBehindSecrets(withLine(0, special)), `${special}`).toEqual(new Set([2]));
        /* and Boom's to another line of its tag, here on room 2's wall */
        const toLine = (special: number): Level => {
            const from = withLine(0, special);
            const linedefs = from.linedefs.map((l, i) => (i === east ? { ...l, tag: 7 } : l));
            return { ...from, things: level.things, linedefs };
        };
        for (const special of [243, 244, 262, 263])
            expect(sectorsBehindSecrets(toLine(special)), `${special}`).toEqual(new Set());
        for (const special of [264, 265, 266, 267])
            expect(sectorsBehindSecrets(toLine(special)), `${special}`).toEqual(new Set([2]));
    });

    it('shows one ground where the automap leaves out the line between two floors at one height', () => {
        const hidden = { flags: TWO_SIDED | ML_DONTDRAW };
        const one = row([{}, {}], [hidden]);
        expect(floorsOf(one)).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR0' });
        const [a, b] = [0, 1].map(
            room => drawnMesh(one).floors.find(f => f.corners.every(c => c.x >= 128 * room))?.rgb,
        );
        expect(a).toBe(b);
        /* at two heights the Outline shows two greys: both floors, and the step, no lintel */
        const two = row([{}, { floor: 24, ceiling: 96 }], [hidden]);
        expect(floorsOf(two)).toEqual({ 0: 'F:FLOOR0', 1: 'F:FLOOR1' });
        expect(wallsAt(two, 128)).toMatchObject([{ bottom: 0, top: 24 }]);
    });
});

const WAD = process.env.FREEDOOM2_WAD;
failWithoutWadUnderGolden(WAD);

/* the Outline's own answer for one level, read off its drawing alone */
function outlineOf(level: Level) {
    const p = projectionFor(level.vertices);
    const drawing = levelToDrawing(level, sectorEdges(level), p);
    if (!drawing.heights) throw new Error(`${level.name}: no heights`);
    const [a, , tx, , d, ty] = projectionAffine(p);
    const x = (u = NaN) => Math.round((u - tx) / a) + 0;
    const y = (v = NaN) => Math.round((v - ty) / d) + 0;
    const { triangles, walls } = decodeHeights(drawing.heights.data);
    const rows = (all: Float32Array, size: number) =>
        Array.from({ length: all.length / size }, (_, i) => [
            ...all.subarray(i * size, (i + 1) * size),
        ]);
    const point = (u = NaN, v = NaN) => `${x(u)},${y(v)}`;
    const pathsOf = (fill: string) =>
        drawing.layers.filter(l => l.fill === fill).flatMap(l => l.paths);
    return {
        /* each floor triangle: its corners and height */
        floors: rows(triangles, 9).map(t =>
            floorKey([0, 3, 6].map(i => point(t[i], t[i + 1])), t[2] ?? NaN),
        ),
        walls: rows(walls, 6).map(([u1, v1, u2, v2, bottom = NaN, top = NaN]) => ({
            ends: [point(u1, v1), point(u2, v2)],
            bottom,
            top,
        })),
        purple: pathsOf(PURPLE),
        /* the end points of every line drawn, in the drawing's own text */
        lines: new Set(
            drawing.layers
                .filter(l => l.stroke !== undefined)
                .flatMap(l => l.paths.join('').split('M').slice(1))
                .map(s => s.split('L').sort().join('|')),
        ),
        text: ({ x: mx, y: my }: { x: number; y: number }) => {
            const round = (n: number) => (Math.round(n * 10) / 10).toString();
            return `${round(24 + (mx - p.minX) * p.scale)} ${round(24 + (p.maxY - my) * p.scale)}`;
        },
    };
}

const floorKey = (corners: string[], height: number) => `${[...corners].sort().join(' ')} @${height}`;
const spanKey = (ends: string[], bottom: number, top: number) =>
    `${[...ends].sort().join(' ')} @${bottom}..${top}`;
const at = (v: { x: number; y: number }) => `${v.x},${v.y}`;

/* what the mesh shows of a level that the Outline doesn't, and the walls only it leaves out */
function compared(looks: MapLooks): string[] {
    const { level } = looks;
    const outline = outlineOf(level);
    const mesh = drawnMesh(looks);
    const floors = new Set(outline.floors);
    /* a floor at this height whose edge runs through the point (earcut drops a straight edge's
     * middle corners, so the point needn't be a corner) */
    const floorAt = (v: { x: number; y: number }, height: number) =>
        mesh.floors.some(
            f =>
                f.corners[0]?.height === height &&
                f.corners.some((c, i) => isBetween(v, c, f.corners[(i + 1) % 3] ?? c)),
        );
    const name = (what: string, where: string) => `${level.name}: ${what} ${where}`;
    const problems: string[] = [];
    const shownFloors = new Set<string>();
    const drawn = drawnSectors(level);
    for (const f of mesh.floors) {
        const key = floorKey(f.corners.map(at), f.corners[0]?.height ?? NaN);
        shownFloors.add(key);
        if (!floors.has(key)) problems.push(name('a floor the Outline has not', key));
        /* each sector's floor is named for it (below) */
        const from = f.texture === WHITE_KEY ? undefined : Number(f.texture.slice('F:S'.length));
        if (from === undefined) continue;
        if (!drawn.has(from) || isSecretSector(level.sectors[from]?.special ?? NaN))
            problems.push(name("a floor in a closet's or a secret's texture", key));
    }
    for (const key of floors)
        if (!shownFloors.has(key)) problems.push(name('no floor where the Outline has one', key));
    for (const w of mesh.walls) {
        const drawn = outline.lines.has([outline.text(w.from), outline.text(w.to)].sort().join('|'));
        /* or a step between two floors it shows as two greys */
        const step = () =>
            [w.from, w.to].every(v => floorAt(v, w.bottom) && floorAt(v, w.top));
        if (!drawn && !step())
            problems.push(name('a wall the Outline has not', spanKey([at(w.from), at(w.to)], w.bottom, w.top)));
    }
    const spans = new Set(mesh.walls.map(w => spanKey([at(w.from), at(w.to)], w.bottom, w.top)));
    for (const w of outline.walls) {
        if (w.top <= w.bottom || w.ends[0] === w.ends[1]) continue;
        const key = spanKey(w.ends, w.bottom, w.top);
        if (!spans.has(key)) problems.push(name('no wall where the Outline has one', key));
    }
    const purpleArea = mesh.floors
        .filter(f => f.texture === WHITE_KEY && f.rgb === PURPLE)
        .reduce((sum, f) => sum + triangleArea(f.corners), 0);
    const outlinePurple = outline.purple.reduce((sum, d) => sum + pathArea(d), 0);
    const { scale } = projectionFor(level.vertices);
    /* the drawing rounds to a tenth of a pixel */
    if (Math.abs(purpleArea * scale * scale - outlinePurple) > 0.02 * outlinePurple + 1)
        problems.push(name('purple floors', `${purpleArea * scale * scale} not ${outlinePurple}`));
    return problems;
}

function isBetween(v: { x: number; y: number }, a: { x: number; y: number }, b: typeof a) {
    const cross = (b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x);
    const along = (v.x - a.x) * (v.x - b.x) + (v.y - a.y) * (v.y - b.y);
    return cross === 0 && along <= 0;
}

const triangleArea = ([a, b, c]: { x: number; y: number }[]) =>
    a && b && c ? Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2 : 0;

/* an evenodd path's area: its loops wind one way, its holes the other */
const pathArea = (d: string) =>
    Math.abs(
        d
            .split('Z')
            .filter(Boolean)
            .map(loop => loop.slice(1).split('L').map(p => p.split(' ').map(Number)))
            .reduce(
                (sum, loop) =>
                    sum +
                    loop.reduce((s, [x1 = NaN, y1 = NaN], i) => {
                        const [x2 = NaN, y2 = NaN] = loop[(i + 1) % loop.length] ?? [];
                        return s + x1 * y2 - x2 * y1;
                    }, 0),
                0,
            ) / 2,
    );

describe.skipIf(!WAD)('DOOM-35 on every level of Freedoom', () => {
    it.each(['freedoom1.wad', 'freedoom2.wad'])(
        'the 3D map of each level of %s shows only what its Outline does',
        name => {
            const file = path.join(path.dirname(WAD ?? ''), name);
            const maps = findMaps(readWad(fs.readFileSync(file), name));
            expect(maps.length).toBeGreaterThan(30);
            const problems = maps.flatMap(map =>
                compared({
                    level: readLevel(map),
                    sides: parseSideLooks(map),
                    /* each floor named for its sector, so a borrowed one tells whose it is; a sky
                     * floor, clear in the 3D map, is then drawn too and floors compare whole */
                    sectors: parseSectorLooks(map).map((s, i) => ({ ...s, floorFlat: `S${i}` })),
                }),
            );
            expect(problems).toEqual([]);
        },
        300_000,
    );
});
