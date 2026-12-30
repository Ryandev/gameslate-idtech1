/* One Doom map → its floorplan SVG and registry LocationMeta (one layer, pins as landmarks, and
 * the level guide's objectives). */
import {
    extent,
    type FloorplanDrawingOutput,
    type LocalManifest,
    type MapLandmark,
} from '@mabelguide/sdk';
import { levelGuide } from './guide.js';
import { exitKeysOf } from './route.js';
import type { Level } from './level.js';
import { levelToNavGraph } from './nav.js';
import { levelToLandmarks } from './pins.js';
import type { GameNames } from '../names.js';
import { sectorEdges } from './sectors.js';
import { levelToDrawing, projectionAffine, projectionFor } from './svg.js';

const MIN_LANDMARKS = 3;
const HYSTERESIS_MS = 500;
/*
 * The web draws the player arrow (pointing up at 0°) rotated clockwise by
 * headingSign·heading + headingOffsetDeg. Doom angles are counter-clockwise from east, so east (0)
 * must rotate 90° and north (90) 0°.
 */
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 90;

export type DoomLocation = LocalManifest['locations'][string];

/* The schema needs three landmarks per layer; tiny maps get bbox-corner calibration pins. */
function padWithCalibration(level: Level, landmarks: MapLandmark[]): MapLandmark[] {
    const x = extent(
        level.vertices.map(v => v.x),
        'vertex x values',
    );
    const y = extent(
        level.vertices.map(v => v.y),
        'vertex y values',
    );
    const corners: [number, number][] = [
        [x.min, y.max],
        [x.max, y.max],
        [x.min, y.min],
        [x.max, y.min],
    ];
    const missing = Math.max(0, MIN_LANDMARKS - landmarks.length);
    const calibration = corners.slice(0, missing).map(([x, y], i): MapLandmark => ({
        id: `calib_${i}`,
        label: 'Map corner',
        world: [x, 0, y],
        kind: 'calibration',
    }));
    return [...landmarks, ...calibration];
}

/** `E1M1` → Episode 1; MAPxx maps belong to Doom II-style IWADs. */
export function actFor(mapName: string): string | undefined {
    const episode = /^E(\d)M\d+$/.exec(mapName)?.[1];
    if (episode) return `Episode ${episode}`;
    return /^MAP\d+$/.test(mapName) ? 'Doom II' : undefined;
}

/**
 * `id` is the map's location id (campaign-scoped, campaigns.ts) and `act` groups it in the
 * location list (the campaign, else the episode); its pins and guide name things as `names`
 * says (names.ts).
 */
export function levelToLocation(
    level: Level,
    opts: { id: string; title?: string | undefined; act?: string | undefined; names: GameNames },
): { drawing: FloorplanDrawingOutput; location: DoomLocation } {
    if (level.vertices.length === 0) throw new Error(`${level.name}: map has no vertices`);
    const { id } = opts;
    const name = opts.title ?? level.name;
    const edges = sectorEdges(level);
    const projection = projectionFor(level.vertices);
    const act = opts.act ?? actFor(level.name);
    const landmarks = padWithCalibration(level, levelToLandmarks(level, edges, { mapId: id, names: opts.names }));
    /* the level guide marks the key and exit pins its objectives point at (DOOM-13) */
    const objectives = levelGuide(level, {
        mapId: id,
        graph: levelToNavGraph(level),
        pins: landmarks,
        names: opts.names,
        exitKeys: exitKeysOf(level, { mapId: id, pins: landmarks }),
    });
    const location: DoomLocation = {
        name,
        ...(act ? { act } : {}),
        ...(objectives.length ? { objectives } : {}),
        map: {
            viewBox: [projection.width, projection.height],
            hysteresisMs: HYSTERESIS_MS,
            layers: [
                {
                    id,
                    name,
                    priority: 1,
                    rooms: [],
                    svg: `maps/${id}.svg`,
                    affine: projectionAffine(projection),
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks,
                },
            ],
        },
    };
    return { drawing: levelToDrawing(level, edges, projection), location };
}
