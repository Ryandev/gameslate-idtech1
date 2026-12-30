import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
    floorplanToSvg,
    type AssetOutput,
    type FloorplanDrawingOutput,
    type InputFile,
} from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { doomAssetExtractor } from './assets.js';
import { floorTriangles } from './floor-triangles.js';
import { failWithoutWadUnderGolden } from './golden-run.js';
import { readLevel, type Vertex } from './level.js';
import { sectorEdges, type Edge } from './sectors.js';
import { findMaps, readWad } from './wad.js';

/*
 * Freedoom 2 (BSD licence, downloaded by scripts/fetch-freedoom.mjs, pinned by sha256) through the
 * extractor: a hash of every output, against golden/freedoom2.json. Floorplans are hashed
 * as the SVG the core writes; images as raw RGBA (the core encodes the PNG).
 * Skipped unless FREEDOOM2_WAD names the WAD. UPDATE_GOLDEN=1 rewrites the golden file.
 */

const WAD = process.env.FREEDOOM2_WAD;
const GOLDEN = path.join(__dirname, 'golden/freedoom2.json');
/* the level guide, readable (DOOM-13): Freedoom is BSD, and these are its maps' own facts */
const GUIDE_GOLDEN = path.join(__dirname, 'golden/freedoom-guide.json');
/* the levels the guide's golden reads: the demo page's first level, and Doom II-style's first;
 * then one for each way the route finds DOOM-19 added: a red key taken from beside its ledge
 * (E1M2), an exit switch in an alcove too low to stand in (E4M3), and a start whose only way on
 * is a lift resting shut against its ceiling (MAP26) */
const GUIDE_LEVELS = [
    { wad: 'freedoom1.wad', map: 'freedoom1.e1m1' },
    { wad: 'freedoom2.wad', map: 'freedoom2.map01' },
    { wad: 'freedoom1.wad', map: 'freedoom1.e1m2' },
    { wad: 'freedoom1.wad', map: 'freedoom1.e4m3' },
    { wad: 'freedoom2.wad', map: 'freedoom2.map26' },
] as const;
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

function inputFor(file: string): InputFile {
    const bytes = fs.readFileSync(file);
    return {
        name: path.basename(file),
        size: bytes.length,
        read: (o, l) => bytes.subarray(o, o + l),
    };
}

/* a level's guide as the app gets it: its objectives, and the pins they point at with their links */
function guideOf(file: string, mapId: string) {
    const input = inputFor(file);
    const location = doomAssetExtractor()
        .buildAsset(mapId, [input])
        .find(o => o.kind === 'location');
    if (location?.kind !== 'location') throw new Error(`${mapId}: no location`);
    const pins = (location.location.map?.layers ?? []).flatMap(l => l.landmarks);
    return {
        objectives: location.location.objectives ?? [],
        pins: pins
            .filter(p => p.requiresObjective || p.links?.some(l => l.label === 'Opened with'))
            .map(p => ({
                id: p.id,
                label: p.label,
                requiresObjective: p.requiresObjective,
                links: p.links,
            })),
    };
}

/* the SVG the core writes, and the heights beside it */
function hashOfDrawing({ heights, ...drawing }: FloorplanDrawingOutput): string {
    if (!heights) return sha(floorplanToSvg(drawing));
    const svg = floorplanToSvg({ ...drawing, heights: { data: 0, reach: heights.reach } });
    return sha(`${sha(svg)} ${sha(heights.data)}`);
}

/* a sector's area by its outline alone, holes taken off: what its triangles must add up to */
const outlineArea = (edges: Edge[]) =>
    Math.abs(edges.reduce((sum, { from, to }) => sum + from.x * to.y - to.x * from.y, 0) / 2);

const triangleArea = (corners: Vertex[]) =>
    corners.reduce((sum, a, i) => {
        const b = corners[i + 1];
        const c = corners[i + 2];
        if (i % 3 !== 0 || !b || !c) return sum;
        return sum + Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
    }, 0);

function hashOf(o: AssetOutput): string {
    switch (o.kind) {
        case 'floorplan':
            return hashOfDrawing(o.drawing);
        case 'location':
            return sha(JSON.stringify(o.location));
        case 'nav':
            return sha(JSON.stringify(o.graph));
        case 'mesh':
            return sha(o.data);
        case 'image':
            return sha(o.pixels);
        case 'notes':
            return sha(o.json);
        case 'labels':
            return sha(JSON.stringify(o.missions));
        case 'sharedLayers':
            return sha(JSON.stringify(o.layers));
    }
}

failWithoutWadUnderGolden(WAD);

describe.skipIf(!WAD)('Freedoom 2 extraction', () => {
    it('builds every map exactly as before', () => {
        const bytes = fs.readFileSync(WAD ?? '');
        const input: InputFile = {
            name: 'freedoom2.wad',
            size: bytes.length,
            read: (o, l) => bytes.subarray(o, o + l),
        };
        const extractor = doomAssetExtractor();
        const { assets, notes } = extractor.listAssets([input], 'files');
        const hashes: Record<string, string> = {};
        for (const asset of assets) {
            for (const o of extractor.buildAsset(asset.id, [input])) {
                hashes[`${o.kind}:${o.id}`] = hashOf(o);
            }
        }
        const actual = { assets: assets.length, notes, hashes };
        if (process.env.UPDATE_GOLDEN) {
            fs.writeFileSync(GOLDEN, `${JSON.stringify(actual, null, 2)}\n`);
        }
        expect(actual).toEqual(JSON.parse(fs.readFileSync(GOLDEN, 'utf8')));
    }, 300_000);

    it("DOOM-28: covers every sector's floor once, on every level of both WADs", () => {
        const dir = path.dirname(WAD ?? '');
        const levels = ['freedoom1.wad', 'freedoom2.wad'].flatMap(name =>
            findMaps(readWad(fs.readFileSync(path.join(dir, name)), name)).map(readLevel),
        );
        expect(levels.length).toBeGreaterThan(60);
        const wrong = levels.flatMap(level =>
            sectorEdges(level).flatMap((edges, sector) =>
                Math.abs(triangleArea(floorTriangles(edges)) - outlineArea(edges)) > 1
                    ? [`${level.name} sector ${sector}`]
                    : [],
            ),
        );
        expect(wrong).toEqual([]);
    }, 300_000);

    it("DOOM-13, DOOM-19: gives each level's guide exactly as before", () => {
        const dir = path.dirname(WAD ?? '');
        const actual = Object.fromEntries(
            GUIDE_LEVELS.map(l => [l.map, guideOf(path.join(dir, l.wad), l.map)]),
        );
        if (process.env.UPDATE_GOLDEN) {
            fs.writeFileSync(GUIDE_GOLDEN, `${JSON.stringify(actual, null, 2)}\n`);
        }
        expect(actual).toEqual(JSON.parse(fs.readFileSync(GUIDE_GOLDEN, 'utf8')));
    }, 300_000);
});
