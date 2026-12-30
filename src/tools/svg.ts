/* Automap-style floorplan, styled like the registry's schematic floorplans (dark, cyan walls). */
import { extent, type FloorplanDrawingOutput, type FloorplanLayer } from '@mabelguide/sdk';
import { levelHeights } from './heights.js';
import { getSector, sideSector, type Level, type Linedef, type Vertex } from './level.js';
import { edgesToLoops, type Edge } from './sectors.js';
import { isSecretSector, lineRole, ML_DONTDRAW, ML_SECRET, type KeyColour } from './specials.js';

const VIEW_WIDTH = 1000;
const PADDING = 24;
/* Doom's blockmap cell; the grid doubles until its cells are at least this many pixels. */
const GRID_UNITS = 128;
const MIN_GRID_PX = 24;

/** The Outline's colours; the 3D map gives a secret's floor, and a plain one, the same (DOOM-35). */
export const COLOURS = {
    background: '#090d16',
    grid: '#131c2e',
    floor: '#13263e',
    secretFloor: '#2e2048',
    wall: '#38bdf8',
    door: '#f59e0b',
    exit: '#4ade80',
    secretExit: '#c084fc',
    /* a wall over the shaded ground: the app's own colour for one near the player's height */
    shadedWall: '#c8cedb',
};
const KEY_COLOURS: Record<KeyColour, string> = {
    blue: '#60a5fa',
    yellow: '#facc15',
    red: '#f87171',
    any: '#e5e7eb',
};

/** Map units → SVG pixels: Doom +y is north, drawn up. */
export interface Projection {
    scale: number;
    minX: number;
    maxY: number;
    width: number;
    height: number;
}

export function projectionFor(vertices: Vertex[]): Projection {
    const x = extent(vertices.map(v => v.x), 'vertex x values');
    const y = extent(vertices.map(v => v.y), 'vertex y values');
    const minX = x.min;
    const maxY = y.max;
    const spanX = Math.max(1, x.max - minX);
    const spanY = Math.max(1, maxY - y.min);
    const scale = (VIEW_WIDTH - 2 * PADDING) / spanX;
    return { scale, minX, maxY, width: VIEW_WIDTH, height: Math.ceil(spanY * scale + 2 * PADDING) };
}

/** The layer affine [a, b, tx, c, d, ty] for world (x = Doom x, z = Doom y). */
export function projectionAffine(p: Projection): [number, number, number, number, number, number] {
    return [p.scale, 0, PADDING - p.scale * p.minX, 0, -p.scale, PADDING + p.scale * p.maxY];
}

const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();

const toDrawing = (p: Projection, v: Vertex): [number, number] => [
    PADDING + (v.x - p.minX) * p.scale,
    PADDING + (p.maxY - v.y) * p.scale,
];

const toSvg = (p: Projection, v: Vertex): string => toDrawing(p, v).map(fmt).join(' ');

type LineGroup = 'wall' | 'step' | 'door' | 'exit' | 'secretExit' | `key-${KeyColour}`;

function hasHeightChange(level: Level, line: Linedef): boolean {
    const front = level.sectors[sideSector(level, line, 0) ?? -1];
    const back = level.sectors[sideSector(level, line, 1) ?? -1];
    if (!front || !back) return false;
    return front.floor !== back.floor || front.ceiling !== back.ceiling;
}

/** What the Outline draws a line as, or undefined for one it leaves out. */
export function lineGroup(level: Level, line: Linedef): LineGroup | undefined {
    /* The floorplan shows what the automap shows. */
    if (line.flags & ML_DONTDRAW) return undefined;
    /* Secret lines exist to look like plain walls on the automap, so they must not show as doors. */
    if (line.flags & ML_SECRET) return 'wall';
    const role = lineRole(line.special);
    if (role.role === 'exit') return role.secret ? 'secretExit' : 'exit';
    if (role.role === 'keyDoor') return `key-${role.key}`;
    if (role.role === 'door') return 'door';
    if (sideSector(level, line, 1) === undefined) return 'wall';
    return hasHeightChange(level, line) ? 'step' : undefined;
}

function linePaths(level: Level, p: Projection): Map<LineGroup, string[]> {
    const groups = new Map<LineGroup, string[]>();
    for (const line of level.linedefs) {
        const group = lineGroup(level, line);
        const a = level.vertices[line.v1];
        const b = level.vertices[line.v2];
        if (!group || !a || !b) continue;
        const list = groups.get(group) ?? [];
        list.push(`M${toSvg(p, a)}L${toSvg(p, b)}`);
        groups.set(group, list);
    }
    return groups;
}

function loopsPath(loops: Vertex[][], p: Projection): string {
    return loops.map(loop => `M${loop.map(v => toSvg(p, v)).join('L')}Z`).join('');
}

/* Sectors with no drawn line (closets, teleport destinations) stay off the floorplan too. */
export function drawnSectors(level: Level): Set<number> {
    const drawn = new Set<number>();
    for (const line of level.linedefs) {
        if (!lineGroup(level, line)) continue;
        for (const side of [0, 1]) {
            const sector = sideSector(level, line, side);
            if (sector !== undefined) drawn.add(sector);
        }
    }
    return drawn;
}

function floorPaths(level: Level, edges: Edge[][], p: Projection, drawn: ReadonlySet<number>) {
    const plain: string[] = [];
    const secret: string[] = [];
    edges.forEach((sectorEdges, index) => {
        if (!drawn.has(index)) return;
        const d = loopsPath(edgesToLoops(sectorEdges), p);
        if (!d) return;
        const target = isSecretSector(getSector(level, index).special) ? secret : plain;
        target.push(d);
    });
    return { plain, secret };
}

function gridLayer(p: Projection): FloorplanLayer {
    let step = GRID_UNITS;
    while (step * p.scale < MIN_GRID_PX) step *= 2;
    const lines: string[] = [];
    const px = step * p.scale;
    const startU = PADDING + (Math.ceil(p.minX / step) * step - p.minX) * p.scale;
    const startV = PADDING + (p.maxY - Math.floor(p.maxY / step) * step) * p.scale;
    for (let u = startU; u < p.width; u += px) lines.push(`M${fmt(u)} 0V${p.height}`);
    for (let v = startV; v < p.height; v += px) lines.push(`M0 ${fmt(v)}H${p.width}`);
    return { stroke: COLOURS.grid, strokeWidth: 1, paths: [lines.join('')] };
}

const STROKES: Record<
    LineGroup,
    Pick<FloorplanLayer, 'stroke' | 'strokeWidth' | 'strokeOpacity'>
> = {
    step: { stroke: COLOURS.wall, strokeOpacity: 0.35, strokeWidth: 1 },
    wall: { stroke: COLOURS.wall, strokeWidth: 1.5 },
    door: { stroke: COLOURS.door, strokeWidth: 3 },
    'key-any': { stroke: KEY_COLOURS.any, strokeWidth: 3 },
    'key-blue': { stroke: KEY_COLOURS.blue, strokeWidth: 3 },
    'key-yellow': { stroke: KEY_COLOURS.yellow, strokeWidth: 3 },
    'key-red': { stroke: KEY_COLOURS.red, strokeWidth: 3 },
    exit: { stroke: COLOURS.exit, strokeWidth: 3 },
    secretExit: { stroke: COLOURS.secretExit, strokeWidth: 3 },
};

/* Key order is draw order, bottom to top: ledges under walls, highlighted lines on top. */
const GROUP_ORDER = Object.keys(STROKES).filter((k): k is LineGroup => k in STROKES);

/*
 * Every wall, faintly, over the shaded ground, where the app draws only the ones near the player's
 * height: a line that hides a secret door has ground on both sides, so unlike a real wall it would
 * vanish with the player above or below, and show the way in (DOOM-30). In the app's own wall
 * colour, it changes nothing on a wall that is drawn; the flat map's walls cover it.
 */
const shadedWallLayer = (paths: string[]): FloorplanLayer => ({
    stroke: COLOURS.shadedWall,
    strokeOpacity: 0.35,
    strokeWidth: 1.5,
    lineCap: 'round',
    paths: [paths.join('')],
});

/**
 * The automap-style floorplan as a drawing; the core writes the SVG (floorplanToSvg). With heights,
 * the app draws the floors and the walls itself, shaded (DOOM-28), and every other layer as here:
 * steps, doors, exits and secret floors lie over the shaded ground.
 */
export function levelToDrawing(level: Level, edges: Edge[][], p: Projection): FloorplanDrawingOutput {
    const groups = linePaths(level, p);
    const drawn = drawnSectors(level);
    const heights = levelHeights({
        level,
        edges,
        drawn,
        walls: level.linedefs.filter(l => lineGroup(level, l) === 'wall'),
        toDrawing: v => toDrawing(p, v),
    });
    const floors = floorPaths(level, edges, p, drawn);
    const wallPaths = groups.get('wall') ?? [];
    const lineLayers = GROUP_ORDER.flatMap((group): FloorplanLayer[] => {
        const paths = groups.get(group);
        if (!paths) return [];
        const marked = group === 'wall' && heights ? { walls: true as const } : {};
        return [{ ...STROKES[group], ...marked, lineCap: 'round', paths: [paths.join('')] }];
    });
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            gridLayer(p),
            {
                fill: COLOURS.floor,
                fillRule: 'evenodd',
                ...(heights ? { ground: true as const } : {}),
                paths: floors.plain,
            },
            { fill: COLOURS.secretFloor, fillRule: 'evenodd', paths: floors.secret },
            ...(heights ? [shadedWallLayer(wallPaths)] : []),
            ...lineLayers,
        ],
        ...(heights ? { heights } : {}),
    };
}
