/*
 * A Doom map → a GS3D mesh for the web's 3D map (packages/web/src/mesh-gl.ts reads it): textured
 * floors (sector outlines triangulated) and walls (one-sided walls, and the steps and lintels
 * between sectors). Ceilings aren't drawn: the map is seen from above. It shows no more than the
 * Outline does, flat or tilted (DOOM-35). World axes match the live position: x = Doom x,
 * y = height, z = Doom y.
 */
import type { AtlasRect } from './atlas.js';
import { floorTriangles } from './floor-triangles.js';
import { isShut, shadedFloors, wallRoom } from './heights.js';
import { getSector, NO_SIDE, sideSector, type Level, type Linedef, type Vertex } from './level.js';
import { sectorEdges } from './sectors.js';
import { shownLooks, type ShownLook } from './shown-looks.js';
import { isSkyFlat, type SectorLook, type SideLook } from './surfaces.js';
import { COLOURS, drawnSectors, lineGroup } from './svg.js';
import { distance } from './distance.js';

const GS3D_HEADER_BYTES = 32;
const VERTEX_BYTES = 36;
const FLAT_UNITS = 64;
/* Linedef flags (doomwiki.org/wiki/Linedef). */
const UPPER_UNPEGGED = 0x8;
const LOWER_UNPEGGED = 0x10;
/* Doom's fake contrast: walls along x are lighter, along y darker. */
const WALL_CONTRAST = 0.09;
/* The darkest sector still reads on a map (Doom's own darkness would be black). */
const MIN_BRIGHTNESS = 0.42;
const WHITE = '__white';

export interface MapLooks {
    level: Level;
    sides: readonly SideLook[];
    sectors: readonly SectorLook[];
}

export const flatKey = (name: string) => `F:${name}`;
export const textureKey = (name: string) => `T:${name}`;
export const WHITE_KEY = WHITE;

/** Every flat and wall texture the mesh will use (keys for the atlas). */
export function surfaceKeys(looks: MapLooks): Set<string> {
    const keys = new Set<string>([WHITE]);
    for (const s of looks.sectors) if (!isSkyFlat(s.floorFlat)) keys.add(flatKey(s.floorFlat));
    for (const s of looks.sides) {
        for (const t of [s.upper, s.lower, s.middle])
            if (t !== '-' && t !== '') keys.add(textureKey(t));
    }
    return keys;
}

type Rgb = readonly [number, number, number];

interface Uv {
    u: number;
    v: number;
}

class Gs3dWriter {
    private readonly chunks: Uint8Array[] = [];
    private count = 0;
    private readonly min = [Infinity, Infinity, Infinity];
    private readonly max = [-Infinity, -Infinity, -Infinity];

    vertex(pos: [number, number, number], uv: Uv, tile: AtlasRect, rgb: Rgb): void {
        const b = new Uint8Array(VERTEX_BYTES);
        const v = new DataView(b.buffer);
        pos.forEach((p, i) => {
            v.setFloat32(i * 4, p, true);
            this.min[i] = Math.min(this.min[i] ?? p, p);
            this.max[i] = Math.max(this.max[i] ?? p, p);
        });
        v.setFloat32(12, uv.u, true);
        v.setFloat32(16, uv.v, true);
        v.setUint16(20, tile.x, true);
        v.setUint16(22, tile.y, true);
        v.setUint16(24, tile.width, true);
        v.setUint16(26, tile.height, true);
        b.set([...rgb, 255], 28);
        /* wrap mode 0 (repeat) on both axes; two bytes of padding */
        this.chunks.push(b);
        this.count++;
    }

    get vertexCount(): number {
        return this.count;
    }

    toBytes(): Uint8Array {
        const out = new Uint8Array(GS3D_HEADER_BYTES + this.count * VERTEX_BYTES);
        const header = new DataView(out.buffer, 0, GS3D_HEADER_BYTES);
        out.set(
            [...'GS3D'].map(c => c.charCodeAt(0)),
            0,
        );
        header.setUint32(4, 1, true);
        header.setUint32(8, this.count, true);
        header.setUint32(12, 0, true);
        const centre = this.min.map((lo, i) => 0.5 * (lo + (this.max[i] ?? lo)));
        centre.forEach((c, i) => header.setFloat32(16 + i * 4, c, true));
        const span = distance(
            (this.max[0] ?? 0) - (this.min[0] ?? 0),
            (this.max[2] ?? 0) - (this.min[2] ?? 0),
        );
        header.setFloat32(28, Math.max(50, span / 2), true);
        this.chunks.forEach((chunk, i) => out.set(chunk, GS3D_HEADER_BYTES + i * VERTEX_BYTES));
        return out;
    }
}

const brightness = (light: number, contrast = 0): number =>
    Math.round(255 * Math.min(1, Math.max(MIN_BRIGHTNESS, light / 255 + contrast)));

/* the middle of the white tile: repeated, its edges take in the atlas around it, as a faint grid */
const SOLID: Uv = { u: 0.5, v: 0.5 };

const grey = (v: number): Rgb => [v, v, v];

/* the Outline's own colour for a floor drawn without its texture */
function outlineRgb(kind: 'secret' | 'plain', contrast = 0): Rgb {
    const n = Number.parseInt(COLOURS[kind === 'secret' ? 'secretFloor' : 'floor'].slice(1), 16);
    const part = (shift: number) => Math.round(((n >> shift) & 255) * (1 + contrast));
    return [part(16), part(8), part(0)];
}

interface WallPart {
    from: Vertex;
    to: Vertex;
    bottom: number;
    top: number;
    texture: string;
    side: SideLook;
    /** texture-space row at the top of the wall (before the sidedef's y offset) */
    rowAtTop: number;
    /** the look of the room it is seen from */
    look: ShownLook;
}

/** Builds meshes against one atlas (a campaign's). */
export class MeshBuilder {
    constructor(private readonly rects: ReadonlyMap<string, AtlasRect>) {}

    private rect(key: string): { tile: AtlasRect; textured: boolean } {
        const tile = this.rects.get(key);
        if (tile) return { tile, textured: true };
        const white = this.rects.get(WHITE);
        if (!white) throw new Error('the atlas has no white tile');
        return { tile: white, textured: false };
    }

    build(looks: MapLooks): Uint8Array {
        const w = new Gs3dWriter();
        const edges = sectorEdges(looks.level);
        const shown = shownLevel(looks);
        for (const i of shown.drawn) {
            const look = shown.looks[i];
            const sector = shown.level.sectors[i];
            if (look && sector) this.floor(w, edgesOrEmpty(edges, i), sector.floor, look);
        }
        for (const line of looks.level.linedefs) {
            for (const part of wallParts(shown, line)) this.wall(w, part);
        }
        if (w.vertexCount === 0) throw new Error(`${looks.level.name}: no geometry to mesh`);
        return w.toBytes();
    }

    private floor(
        w: Gs3dWriter,
        edges: ReturnType<typeof sectorEdges>[number],
        height: number,
        shown: ShownLook,
    ): void {
        if (shown.kind === 'textured' && isSkyFlat(shown.look.floorFlat)) return;
        const { tile, rgb } = this.floorPaint(shown);
        for (const v of floorTriangles(edges)) {
            const uv =
                shown.kind === 'textured' ? { u: v.x / FLAT_UNITS, v: -v.y / FLAT_UNITS } : SOLID;
            w.vertex([v.x, height, v.y], uv, tile, rgb);
        }
    }

    private floorPaint(shown: ShownLook): { tile: AtlasRect; rgb: Rgb } {
        if (shown.kind !== 'textured')
            return { tile: this.rect(WHITE).tile, rgb: outlineRgb(shown.kind) };
        const { floorFlat, light } = shown.look;
        const { tile, textured } = this.rect(flatKey(floorFlat));
        return { tile, rgb: grey(Math.round(brightness(light) * (textured ? 1 : 0.6))) };
    }

    private wall(w: Gs3dWriter, p: WallPart): void {
        if (p.top <= p.bottom) return;
        const { tile, textured } = this.rect(
            p.look.kind === 'textured' ? textureKey(p.texture) : WHITE,
        );
        const tex = textured ? this.texSize(p.texture) : { width: 64, height: 64 };
        const length = distance(p.to.x - p.from.x, p.to.y - p.from.y);
        const u0 = p.side.xOffset / tex.width;
        const u1 = (p.side.xOffset + length) / tex.width;
        const vTop = (p.rowAtTop + p.side.yOffset) / tex.height;
        const vBottom = vTop + (p.top - p.bottom) / tex.height;
        const alongX = Math.abs(p.to.y - p.from.y) < Math.abs(p.to.x - p.from.x);
        const contrast = alongX ? WALL_CONTRAST : -WALL_CONTRAST;
        const rgb =
            p.look.kind === 'textured'
                ? grey(brightness(p.look.look.light, contrast))
                : outlineRgb(p.look.kind, contrast);
        const corner = (v: Vertex, h: number, u: number, vv: number) =>
            w.vertex([v.x, h, v.y], p.look.kind === 'textured' ? { u, v: vv } : SOLID, tile, rgb);
        corner(p.from, p.top, u0, vTop);
        corner(p.to, p.top, u1, vTop);
        corner(p.to, p.bottom, u1, vBottom);
        corner(p.from, p.top, u0, vTop);
        corner(p.to, p.bottom, u1, vBottom);
        corner(p.from, p.bottom, u0, vBottom);
    }

    /* The original texture size (tiles are scaled down in the atlas; uv is in texture repeats). */
    private readonly sizes = new Map<string, { width: number; height: number }>();

    setTextureSize(name: string, width: number, height: number): void {
        this.sizes.set(name, { width, height });
    }

    private texSize(name: string): { width: number; height: number } {
        return this.sizes.get(name) ?? { width: 64, height: 64 };
    }
}

const edgesOrEmpty = (edges: ReturnType<typeof sectorEdges>, i: number) => edges[i] ?? [];

/* The level as the Outline shows it: the sectors it draws, each at the height it is shaded at (a
 * shut door sunk below its room is no pit, DOOM-29), and the look each may have. */
interface ShownLevel {
    /** with the shaded floors, for the walls' spans */
    level: Level;
    /** as the WAD has it, which the Outline's questions are asked of */
    source: Level;
    sides: readonly SideLook[];
    sectors: readonly SectorLook[];
    looks: readonly ShownLook[];
    drawn: ReadonlySet<number>;
    /** the real walls the Outline draws in open rooms it shows textured, but switches and other lines that do something */
    walls: readonly Linedef[];
}

function shownLevel({ level, sides, sectors }: MapLooks): ShownLevel {
    const floors = shadedFloors(level);
    const drawn = drawnSectors(level);
    const looks = shownLooks(level, sectors, drawn);
    const walls = level.linedefs.filter(line => {
        const room = sideSector(level, line, 0);
        if (room === undefined || sideSector(level, line, 1) !== undefined) return false;
        const isPlainWall = line.special === 0 && lineGroup(level, line) === 'wall';
        return isPlainWall && looks[room]?.kind === 'textured' && !isShut(getSector(level, room));
    });
    return {
        level: {
            ...level,
            sectors: level.sectors.map((s, i) => {
                const floor = floors[i] ?? s.floor;
                return { ...s, floor, ceiling: Math.max(s.ceiling, floor) };
            }),
        },
        source: level,
        sides,
        sectors,
        looks,
        drawn,
        walls,
    };
}

/* One-sided: the middle texture, floor to ceiling. Two-sided: a lower step where the floors
 * differ and a lintel where the ceilings differ (not between two sky ceilings), each textured
 * from the side that faces it, with Doom's pegging rules for where the texture starts. A line the
 * Outline draws as a wall is one here too, and one it leaves out has only its floors' step, which
 * the Outline shows as two greys (DOOM-30). */
function wallParts(shown: ShownLevel, line: Linedef): WallPart[] {
    const { level, source, drawn } = shown;
    const v1 = level.vertices[line.v1];
    const v2 = level.vertices[line.v2];
    const front = sideOf(shown, line.right);
    if (!v1 || !v2 || !front) return [];
    const group = lineGroup(source, line);
    const back = sideOf(shown, line.left);
    if (!back) {
        if (!group) return [];
        const top = front.sector.ceiling;
        const rowAtTop = line.flags & LOWER_UNPEGGED ? -(top - front.sector.floor) : 0;
        return [
            {
                from: v1,
                to: v2,
                bottom: front.sector.floor,
                top,
                texture: front.side.middle,
                side: front.side,
                rowAtTop,
                look: front.look,
            },
        ];
    }
    if (group === 'wall') return posingWall(shown, line, { from: v1, to: v2 });
    const parts = [
        ...steps(line, { from: v1, to: v2 }, front, back),
        ...steps(line, { from: v2, to: v1 }, back, front),
    ];
    if (group) return parts;
    return drawn.has(front.index) && drawn.has(back.index)
        ? parts.filter(p => p.kind === 'step')
        : [];
}

/*
 * A line the automap draws as a wall to hide what is behind it stands as one: over the span the
 * Outline gives it (wallRoom), looking as the real wall it joins does, since the door's own texture
 * can tell it apart. Between a room and a secret it is seen from the room: the secret's colour on
 * it would mark the way in. Where no real wall joins it, it looks as the room's longest, and in a
 * room with none it keeps the texture of its own side.
 */
function posingWall(
    shown: ShownLevel,
    line: Linedef,
    ends: { from: Vertex; to: Vertex },
): WallPart[] {
    const room = wallRoom(shown.source, line);
    const sides = [line.right, line.left]
        .map(s => sideOf(shown, s))
        .filter(s => s !== undefined);
    const stands = sides.find(s => s.index === room);
    if (!stands) return [];
    const isOpen = (s: SideCtx) => !isShut(getSector(shown.source, s.index));
    const seen = [stands, ...sides].find(s => isOpen(s) && s.look.kind === 'textured') ?? stands;
    const beside = realWallBeside(shown, line, seen.index);
    const side = (beside && shown.sides[beside.right]) ?? seen.side;
    const given = [side.middle, side.upper, side.lower].find(t => t !== '-' && t !== '');
    return [
        {
            ...ends,
            bottom: stands.sector.floor,
            top: stands.sector.ceiling,
            texture: given ?? side.middle,
            side,
            rowAtTop:
                beside && beside.flags & LOWER_UNPEGGED
                    ? stands.sector.floor - stands.sector.ceiling
                    : 0,
            look: seen.look,
        },
    ];
}

/* the real wall a posing line continues: one it joins, of its room first, else its room's longest */
function realWallBeside(shown: ShownLevel, line: Linedef, room: number): Linedef | undefined {
    const inRoom = (l: Linedef) => shown.level.sideSectors[l.right] === room;
    const joined = shown.walls.filter(l =>
        [l.v1, l.v2].some(v => v === line.v1 || v === line.v2),
    );
    const length = (l: Linedef) => {
        const a = shown.level.vertices[l.v1];
        const b = shown.level.vertices[l.v2];
        return a && b ? distance(b.x - a.x, b.y - a.y) : 0;
    };
    return (
        joined.find(inRoom) ??
        joined[0] ??
        shown.walls
            .filter(inRoom)
            .reduce<Linedef | undefined>(
                (best, l) => (best && length(best) >= length(l) ? best : l),
                undefined,
            )
    );
}

interface SideCtx {
    index: number;
    side: SideLook;
    sector: { floor: number; ceiling: number };
    look: ShownLook;
    sky: boolean;
}

/* undefined for a line's missing side */
function sideOf(shown: ShownLevel, sidedef: number): SideCtx | undefined {
    if (sidedef === NO_SIDE) return undefined;
    const side = shown.sides[sidedef];
    const index = shown.level.sideSectors[sidedef];
    if (!side || index === undefined) return undefined;
    const sector = shown.level.sectors[index];
    const look = shown.looks[index];
    const own = shown.sectors[index];
    if (!sector || !look || !own) return undefined;
    return { index, side, sector, look, sky: isSkyFlat(own.ceilingFlat) };
}

/** The lower step and lintel seen from `near` looking at `far`. */
function steps(
    line: Linedef,
    { from, to }: { from: Vertex; to: Vertex },
    near: SideCtx,
    far: SideCtx,
): (WallPart & { kind: 'step' | 'lintel' })[] {
    const parts: (WallPart & { kind: 'step' | 'lintel' })[] = [];
    if (far.sector.floor > near.sector.floor) {
        const rowAtTop = line.flags & LOWER_UNPEGGED ? near.sector.ceiling - far.sector.floor : 0;
        parts.push({
            kind: 'step',
            from,
            to,
            bottom: near.sector.floor,
            top: far.sector.floor,
            texture: near.side.lower,
            side: near.side,
            rowAtTop,
            look: near.look,
        });
    }
    if (far.sector.ceiling < near.sector.ceiling && !(near.sky && far.sky)) {
        const height = near.sector.ceiling - far.sector.ceiling;
        const rowAtTop = line.flags & UPPER_UNPEGGED ? 0 : -height;
        parts.push({
            kind: 'lintel',
            from,
            to,
            bottom: far.sector.ceiling,
            top: near.sector.ceiling,
            texture: near.side.upper,
            side: near.side,
            rowAtTop,
            look: near.look,
        });
    }
    return parts;
}
