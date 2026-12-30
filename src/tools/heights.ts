/*
 * A level's floors and walls with their heights, beside its floorplan, so the app shades the ground
 * by its height relative to the player (the core's MAP-65 to MAP-92, DOOM-28 to DOOM-30). A sector's
 * floor is one height, so the shading is the level's own flat steps.
 */
import { encodeHeights, HEIGHTS_MAX_TRIANGLES, HEIGHTS_MAX_WALLS } from '@mabelguide/sdk';
import type { FloorplanDrawingOutput } from '@mabelguide/sdk';
import { floorTriangles } from './floor-triangles.js';
import {
    getSector,
    sideSector,
    type Level,
    type Linedef,
    type Sector,
    type Vertex,
} from './level.js';
import type { Edge } from './sectors.js';

/*
 * The height difference, in map units, where the grey stops changing. One 24-unit step (the most
 * Doom's marine walks up) is then a quarter of the way from the player's grey to the lightest, and
 * the 200 to 600 units most of Freedoom's levels span don't run into its ends.
 */
export const HEIGHTS_REACH = 600;

const VERTICES_PER_TRIANGLE = 3;

/* a door or a pillar with its ceiling down on its floor */
export const isShut = ({ floor, ceiling }: Sector): boolean => ceiling <= floor;

/* The lowest floor beside each sector, of those not shut themselves; none when there is none. */
function lowestFloorsBeside(level: Level): Map<number, number> {
    const lowest = new Map<number, number>();
    const beside = (sector: number, other: number) => {
        const room = getSector(level, other);
        if (isShut(room)) return;
        const { floor } = room;
        lowest.set(sector, Math.min(lowest.get(sector) ?? floor, floor));
    };
    for (const line of level.linedefs) {
        const right = sideSector(level, line, 0);
        const left = sideSector(level, line, 1);
        if (right === undefined || left === undefined) continue;
        beside(right, left);
        beside(left, right);
    }
    return lowest;
}

/**
 * The height each sector's floor is shaded at: the one the level starts with. A shut one (a door,
 * a pillar: its ceiling down on its floor) hides that floor, so one sunk below everything beside it
 * is shaded at the lowest floor beside it, never as a pit where the player sees a solid block.
 */
export function shadedFloors(level: Level): number[] {
    const beside = lowestFloorsBeside(level);
    return level.sectors.map((sector, i) =>
        isShut(sector) ? Math.max(sector.floor, beside.get(i) ?? sector.floor) : sector.floor,
    );
}

/* The room a wall belongs to, whose floor and ceiling it stands between: the one it faces. A line
 * posing as a wall has a room behind it too, which must not decide when it's drawn bright, or it
 * would stand out from the walls it joins (DOOM-30); facing a shut door, it is the room's behind. */
export function wallRoom(level: Level, line: Linedef): number | undefined {
    const rooms = [sideSector(level, line, 0), sideSector(level, line, 1)].filter(
        s => s !== undefined,
    );
    return rooms.find(r => !isShut(getSector(level, r))) ?? rooms[0];
}

export interface HeightsInput {
    level: Level;
    edges: Edge[][];
    /** the sectors the floorplan draws; the others stay off the shaded map too */
    drawn: ReadonlySet<number>;
    /** the lines the floorplan draws as walls */
    walls: readonly Linedef[];
    /** map units → the drawing's */
    toDrawing: (v: Vertex) => [number, number];
}

/** The drawing's heights; undefined for a level past what the app takes, whose map stays flat. */
export function levelHeights({
    level,
    edges,
    drawn,
    walls,
    toDrawing,
}: HeightsInput): FloorplanDrawingOutput['heights'] {
    const floors = shadedFloors(level);
    const corners = [...drawn].flatMap(sector => {
        const height = floors[sector] ?? getSector(level, sector).floor;
        return floorTriangles(edges[sector] ?? []).map(v => [...toDrawing(v), height]);
    });
    const triangles = Array.from({ length: corners.length / VERTICES_PER_TRIANGLE }, (_, i) =>
        corners.slice(i * VERTICES_PER_TRIANGLE, (i + 1) * VERTICES_PER_TRIANGLE).flat(),
    );
    const upright = walls.flatMap(line => {
        const from = level.vertices[line.v1];
        const to = level.vertices[line.v2];
        const index = wallRoom(level, line);
        const room = index === undefined ? undefined : getSector(level, index);
        return from && to && room
            ? [[...toDrawing(from), ...toDrawing(to), room.floor, Math.max(room.floor, room.ceiling)]]
            : [];
    });
    if (triangles.length > HEIGHTS_MAX_TRIANGLES || upright.length > HEIGHTS_MAX_WALLS)
        return undefined;
    return { data: encodeHeights({ triangles, walls: upright }), reach: HEIGHTS_REACH };
}
