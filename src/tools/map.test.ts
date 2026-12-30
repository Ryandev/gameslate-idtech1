import {
    LocationMetaSchema,
    type Condition,
    FloorplanDrawingSchema,
    floorplanToSvg,
} from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { levelToLocation } from './map.js';
import { secretCollectedBy, skillGate } from './pins.js';
import { PICKUP_NAMES, type GameNames } from '../names.js';
import { interiorPoint } from './sectors.js';
import { buildWad, int16s, squareRoomLumps, type RoomThing } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

const ALL_SKILLS = 0x7;

function squareRoom(
    things: RoomThing[],
    opts: { special?: number; exitSpecial?: number } = {},
    names: GameNames = 'doom',
) {
    const [map] = findMaps(readWad(buildWad(squareRoomLumps(things, opts)), 'test'));
    if (!map) throw new Error('no map');
    return levelToLocation(readLevel(map), { id: `test.${map.name.toLowerCase()}`, names });
}

describe('skillGate', () => {
    /* a skill as either game sends it: Doom's id, then Freedoom's (names.ts, DOOM-18) */
    const either = (...skills: string[]): Condition => ({
        any: skills.flatMap(s => [{ difficulty: s }, { difficulty: `freedoom_${s}` }]),
    });
    it.each<[number, ReturnType<typeof skillGate>]>([
        [ALL_SKILLS, { kind: 'always' }],
        [ALL_SKILLS | 0x10, { kind: 'never' }],
        [0, { kind: 'never' }],
        /* the shorter of "hidden on these" and "not shown on these" */
        [0x1, { kind: 'gated', hiddenWhen: { not: either('itytd', 'hntr') } }],
        [0x2, { kind: 'gated', hiddenWhen: { not: either('hmp') } }],
        [0x4, { kind: 'gated', hiddenWhen: { not: either('uv', 'nm') } }],
        [0x3, { kind: 'gated', hiddenWhen: either('uv', 'nm') }],
        [0x6, { kind: 'gated', hiddenWhen: either('itytd', 'hntr') }],
        [0x5, { kind: 'gated', hiddenWhen: either('hmp') }],
        /* Boom's not-in-deathmatch/coop bits don't affect single player */
        [ALL_SKILLS | 0x20 | 0x40, { kind: 'always' }],
    ])('flags %i', (flags, gate) => {
        expect(skillGate(flags)).toEqual(gate);
    });
});

describe('secretCollectedBy', () => {
    it('indexes the little-endian sector bitset', () => {
        expect(secretCollectedBy(0)).toEqual({ bit: { set: 'secrets', index: 0, mask: 1 } });
        expect(secretCollectedBy(13)).toEqual({ bit: { set: 'secrets', index: 1, mask: 32 } });
    });
});

describe('interiorPoint', () => {
    it('lands inside an L-shaped room, where the centroid would not', () => {
        const pts = [
            { x: 0, y: 0 },
            { x: 0, y: 300 },
            { x: 100, y: 300 },
            { x: 100, y: 100 },
            { x: 300, y: 100 },
            { x: 300, y: 0 },
        ];
        const edges = pts.map((from, i) => ({ from, to: pts[(i + 1) % pts.length] ?? from }));
        const p = interiorPoint(edges);
        expect(p).toBeDefined();
        const inside =
            (p?.x ?? -1) >= 0 &&
            (p?.y ?? -1) >= 0 &&
            ((p?.x ?? 999) <= 100 || (p?.y ?? 999) <= 100);
        expect(inside).toBe(true);
    });
});

describe('interiorPoint on a sector in separate pieces', () => {
    /* Regression: Legacy of Rust MAP02's secret sector is a small room and a triangle ~2,000 units
     * apart; scanlines across the whole sector missed both and extraction failed. */
    it('lands inside one of the pieces', () => {
        const loop = (pts: Array<{ x: number; y: number }>) =>
            pts.map((from, i) => ({ from, to: pts[(i + 1) % pts.length] ?? from }));
        const room = loop([
            { x: 1340, y: -1282 },
            { x: 1284, y: -1314 },
            { x: 1252, y: -1258 },
            { x: 1308, y: -1226 },
        ]);
        const triangle = loop([
            { x: 3520, y: -3520 },
            { x: 3456, y: -3520 },
            { x: 3488, y: -3488 },
        ]);
        const p = interiorPoint([...room, ...triangle]);
        if (!p) throw new Error('no interior point');
        const inRoom = p.x > 1252 && p.x < 1340 && p.y > -1314 && p.y < -1226;
        const inTriangle = p.y > -3520 && p.y < -3488;
        expect(inRoom || inTriangle).toBe(true);
    });
});

describe('item pins', () => {
    it('merges a stack of the same item into one pin, collected once every item is gone', () => {
        const { location } = squareRoom([
            { x: 100, y: 100, type: 2011 },
            { x: 110, y: 100, type: 2011 },
            { x: 200, y: 200, type: 2048 },
        ]);
        const pins = location.map?.layers[0]?.landmarks ?? [];
        const stim = pins.find(p => p.label === 'Stimpack');
        expect(pins.filter(p => p.label === 'Stimpack')).toHaveLength(1);
        expect(stim?.collectedBy).toEqual({
            all: [{ not: { flag: 'item_100_100_2011' } }, { not: { flag: 'item_110_100_2011' } }],
        });
        expect(pins.find(p => p.label === 'Box of Bullets')?.collectedBy).toEqual({
            not: { flag: 'item_200_200_2048' },
        });
    });
});

describe('DOOM-18: item pins are named as the game being played names them', () => {
    /* one of every pickup, a step apart in the room */
    const every = [...PICKUP_NAMES.keys()].map((type, i) => ({
        x: 8 + (i % 8) * 16,
        y: 8 + Math.floor(i / 8) * 16,
        type,
    }));
    const labels = (names: GameNames) =>
        (squareRoom(every, {}, names).location.map?.layers[0]?.landmarks ?? [])
            .filter(p => /^(thing|item)_/.test(p.id) && p.kind !== 'entry')
            .map(p => p.label);

    it("names each by Freedoom's name in a Freedoom game", () => {
        expect(labels('freedoom')).toEqual([...PICKUP_NAMES.values()].map(n => n.freedoom));
    });

    it("names each by Doom's name in Doom", () => {
        expect(labels('doom')).toEqual([...PICKUP_NAMES.values()].map(n => n.doom));
    });
});

describe('levelToLocation on a square room', () => {
    const { drawing, location } = squareRoom(
        [
            { x: 128, y: 128, type: 1 },
            { x: 64, y: 64, type: 5, flags: 0x4 },
            { x: 200, y: 200, type: 2001, flags: ALL_SKILLS | 0x10 },
            { x: 32, y: 32, type: 3004 },
        ],
        { special: 9, exitSpecial: 11 },
    );
    /* the core writes the floorplan's SVG from the drawing */
    const { heights, ...flat } = drawing;
    if (!heights) throw new Error('no heights');
    /* across the sandbox the heights' bytes are a reference */
    const wire = { ...flat, heights: { data: 0, reach: heights.reach } };
    const svg = floorplanToSvg(FloorplanDrawingSchema.parse(wire));
    const layer = location.map?.layers[0];
    const landmarks = layer?.landmarks ?? [];

    it('is schema-valid with lower-case ids and a local svg path', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(layer?.id).toBe('test.map01');
        expect(layer?.svg).toBe('maps/test.map01.svg');
        expect(location.act).toBe('Doom II');
    });

    it('draws the one-sided walls, the exit line and the secret floor', () => {
        expect(svg).toMatch(/<path stroke="#38bdf8" stroke-width="1.5"[^>]* d="M[^"]+"/);
        expect(svg).toContain('stroke="#4ade80"');
        expect(svg).toMatch(/<g fill="#2e2048"[^>]*>\s*<path d="M/);
    });

    it('pins the start, the gated keycard, the exit and the secret; skips enemies and multiplayer things', () => {
        expect(landmarks.map(l => [l.id, l.label, l.kind])).toEqual([
            ['thing_0', 'Player Start', 'entry'],
            ['item_blue_keycard', 'Blue Keycard', 'objective'],
            ['exit_1', 'Exit', 'exit'],
            ['secret_0', 'Secret', 'poi'],
        ]);
        expect(landmarks[0]?.spoilerFree).toBe(true);
        expect(landmarks[0]?.world).toEqual([128, 16, 128]);
        expect(landmarks[1]?.hiddenWhen).toEqual({
            not: {
                any: [
                    { difficulty: 'uv' },
                    { difficulty: 'freedoom_uv' },
                    { difficulty: 'nm' },
                    { difficulty: 'freedoom_nm' },
                ],
            },
        });
        expect(landmarks[2]?.world).toEqual([128, 16, 256]);
        expect(landmarks[3]?.collectedBy).toEqual(secretCollectedBy(0));
    });

    it("collects the keycard's pin once the item placed there leaves the level", () => {
        expect(landmarks[1]?.collectedBy).toEqual({
            not: { flag: expect.stringMatching(/^item_\d+_\d+_5$/) },
        });
    });

    it('projects every pin inside the room on the floorplan, north up', () => {
        const [a, b, tx, c, d, ty] = layer?.affine ?? [0, 0, 0, 0, 0, 0];
        const [w, h] = location.map?.viewBox ?? [0, 0];
        const toUv = (x: number, z: number) => [a * x + b * z + tx, c * x + d * z + ty];
        const [, vSouth] = toUv(0, 0);
        const [, vNorth] = toUv(0, 256);
        expect(vNorth).toBeLessThan(vSouth ?? 0);
        for (const lm of landmarks) {
            const [u, v] = toUv(lm.world[0], lm.world[2]);
            expect(u).toBeGreaterThanOrEqual(0);
            expect(u).toBeLessThanOrEqual(w);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(h);
        }
        const secret = landmarks[3]?.world ?? [-1, 0, -1];
        expect(secret[0]).toBeGreaterThan(0);
        expect(secret[0]).toBeLessThan(256);
        expect(secret[2]).toBeGreaterThan(0);
        expect(secret[2]).toBeLessThan(256);
    });

    it('turns the player arrow so Doom east (0°) points right on screen', () => {
        expect(((layer?.headingSign ?? 0) * 0 + (layer?.headingOffsetDeg ?? 0)) % 360).toBe(90);
        expect(((layer?.headingSign ?? 0) * 90 + (layer?.headingOffsetDeg ?? 0)) % 360).toBe(0);
    });
});

describe('calibration padding', () => {
    it('adds corner calibration pins when a map has fewer than three', () => {
        const { location } = squareRoom([{ x: 128, y: 128, type: 1 }]);
        const landmarks = location.map?.layers[0]?.landmarks ?? [];
        expect(landmarks.map(l => l.kind)).toEqual(['entry', 'calibration', 'calibration']);
        expect(landmarks[1]?.world).toEqual([0, 0, 256]);
    });
});

describe('pin categories', () => {
    it('declares every category a pickup pin can carry, in the pack', async () => {
        const { catalogue } = await import('../catalogue.js');
        const declared = new Set((catalogue.pinCategories ?? []).map(c => c.id));
        const { PICKUP_CATEGORIES } = await import('./pins.js');
        expect([...PICKUP_CATEGORIES].filter(c => !declared.has(c))).toEqual([]);
    });
});

/* The sandbox refuses a call of over 65535 arguments; Node overflows its stack at this size. */
const MANY = 300_000;

describe('interiorPoint on a sector with more edges than a call takes arguments', () => {
    it('DOOM-05: finds the middle of a 150,000-sided polygon', () => {
        const sides = MANY / 2;
        const pts = Array.from({ length: sides }, (_, i) => ({
            x: 1000 * Math.cos((2 * Math.PI * i) / sides),
            y: 1000 * Math.sin((2 * Math.PI * i) / sides),
        }));
        const edges = pts.map((from, i) => ({ from, to: pts[(i + 1) % sides] ?? from }));
        const p = interiorPoint(edges);
        expect(Math.abs(p?.x ?? Infinity)).toBeLessThan(1);
        expect(Math.abs(p?.y ?? Infinity)).toBeLessThan(1);
    });
});

describe('levelToLocation on a map with more vertices than a call takes arguments', () => {
    it('DOOM-05: frames the map on every vertex', () => {
        const SPAN = 60_000;
        const extra = Array.from({ length: MANY }, (_, i) => [(i % SPAN) - SPAN / 2, 0]);
        const lumps = squareRoomLumps([{ x: 128, y: 128, type: 1 }]).map(l =>
            l.name === 'VERTEXES' && l.data
                ? { ...l, data: Buffer.concat([l.data, int16s(extra)]) }
                : l,
        );
        const [map] = findMaps(readWad(buildWad(lumps), 'test'));
        if (!map) throw new Error('no map');
        const { location } = levelToLocation(readLevel(map), { id: 'test.big', names: 'doom' });
        const layer = location.map?.layers[0];
        /* scale = (width - 2 * padding) / x span; x runs from -30000 to 29999 */
        const scale = (1000 - 2 * 24) / (SPAN - 1);
        expect(layer?.affine[0]).toBeCloseTo(scale);
        expect(layer?.affine[2]).toBeCloseTo(24 + scale * (SPAN / 2));
        expect(layer?.landmarks.find(l => l.id === 'calib_0')?.world).toEqual([-SPAN / 2, 0, 256]);
    });
});

describe('levelToLocation on a map with no vertices', () => {
    it('throws naming the map, before any fold over its vertices', () => {
        const [map] = findMaps(readWad(buildWad(squareRoomLumps([])), 'test'));
        if (!map) throw new Error('no map');
        const level = { ...readLevel(map), vertices: [] };
        expect(() => levelToLocation(level, { id: 'test.empty', names: 'doom' })).toThrow(
            'MAP01: map has no vertices',
        );
    });
});
