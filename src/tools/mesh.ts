/*
 * A Doom map → a GS3D mesh for the web's 3D map (packages/web/src/mesh-gl.ts reads it): textured
 * floors (sector outlines triangulated) and walls (one-sided walls, and the steps and lintels
 * between sectors). Ceilings aren't drawn: the map is seen from above. World axes match the live
 * position: x = Doom x, y = height, z = Doom y.
 */
import earcut from 'earcut';
import type { AtlasRect } from './atlas.js';
import { NO_SIDE, type Level, type Linedef, type Vertex } from './level.js';
import { edgesToLoops, sectorEdges } from './sectors.js';
import { isSkyFlat, type SectorLook, type SideLook } from './surfaces.js';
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

interface Uv {
    u: number;
    v: number;
}

class Gs3dWriter {
    private readonly chunks: Uint8Array[] = [];
    private count = 0;
    private readonly min = [Infinity, Infinity, Infinity];
    private readonly max = [-Infinity, -Infinity, -Infinity];

    vertex(pos: [number, number, number], uv: Uv, tile: AtlasRect, rgb: number): void {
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
        b.set([rgb, rgb, rgb, 255], 28);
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

/* Sector edges run with the sector on their right, so its outer boundaries wind clockwise
 * (negative area) and the boundaries of holes in it (pillars) anticlockwise. */
function floorTriangles(edges: ReturnType<typeof sectorEdges>[number]): Vertex[] {
    const loops = edgesToLoops(edges);
    const outers = loops.filter(l => signedArea(l) < 0);
    const holes = loops.filter(l => signedArea(l) > 0);
    const out: Vertex[] = [];
    for (const outer of outers) {
        const inner = holes.filter(h => h[0] && contains(outer, h[0]));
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

interface WallPart {
    from: Vertex;
    to: Vertex;
    bottom: number;
    top: number;
    texture: string;
    side: SideLook;
    /** texture-space row at the top of the wall (before the sidedef's y offset) */
    rowAtTop: number;
    light: number;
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
        looks.level.sectors.forEach((sector, i) => {
            const look = looks.sectors[i];
            if (look) this.floor(w, edgesOrEmpty(edges, i), sector.floor, look);
        });
        for (const line of looks.level.linedefs) {
            for (const part of wallParts(looks, line)) this.wall(w, part);
        }
        if (w.vertexCount === 0) throw new Error(`${looks.level.name}: no geometry to mesh`);
        return w.toBytes();
    }

    private floor(
        w: Gs3dWriter,
        edges: ReturnType<typeof sectorEdges>[number],
        height: number,
        look: SectorLook,
    ): void {
        if (isSkyFlat(look.floorFlat)) return;
        const { tile, textured } = this.rect(flatKey(look.floorFlat));
        const rgb = textured ? brightness(look.light) : Math.round(brightness(look.light) * 0.6);
        for (const v of floorTriangles(edges)) {
            w.vertex([v.x, height, v.y], { u: v.x / FLAT_UNITS, v: -v.y / FLAT_UNITS }, tile, rgb);
        }
    }

    private wall(w: Gs3dWriter, p: WallPart): void {
        if (p.top <= p.bottom) return;
        const { tile, textured } = this.rect(textureKey(p.texture));
        const tex = textured ? this.texSize(p.texture) : { width: 64, height: 64 };
        const length = distance(p.to.x - p.from.x, p.to.y - p.from.y);
        const u0 = p.side.xOffset / tex.width;
        const u1 = (p.side.xOffset + length) / tex.width;
        const vTop = (p.rowAtTop + p.side.yOffset) / tex.height;
        const vBottom = vTop + (p.top - p.bottom) / tex.height;
        const alongX = Math.abs(p.to.y - p.from.y) < Math.abs(p.to.x - p.from.x);
        const rgb = brightness(p.light, alongX ? WALL_CONTRAST : -WALL_CONTRAST);
        const corner = (v: Vertex, h: number, u: number, vv: number) =>
            w.vertex([v.x, h, v.y], { u, v: vv }, tile, rgb);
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

/* One-sided: the middle texture, floor to ceiling. Two-sided: a lower step where the floors
 * differ and a lintel where the ceilings differ (not between two sky ceilings), each textured
 * from the side that faces it, with Doom's pegging rules for where the texture starts. */
function wallParts(looks: MapLooks, line: Linedef): WallPart[] {
    const { level } = looks;
    const v1 = level.vertices[line.v1];
    const v2 = level.vertices[line.v2];
    const front = sideOf(looks, line.right);
    if (!v1 || !v2 || !front) return [];
    const back = line.left === NO_SIDE ? undefined : sideOf(looks, line.left);
    if (!back) {
        const top = front.sector.ceiling;
        const rowAtTop = line.flags & LOWER_UNPEGGED ? -(top - front.sector.floor) : 0;
        return [
            {
                from: v1,
                to: v2,
                bottom: front.sector.floor,
                top,
                texture: front.look.middle,
                side: front.look,
                rowAtTop,
                light: front.light,
            },
        ];
    }
    return [
        ...steps(line, { from: v1, to: v2 }, front, back),
        ...steps(line, { from: v2, to: v1 }, back, front),
    ];
}

interface SideCtx {
    look: SideLook;
    sector: { floor: number; ceiling: number };
    light: number;
    sky: boolean;
}

function sideOf(looks: MapLooks, sidedef: number): SideCtx | undefined {
    const look = looks.sides[sidedef];
    const sectorIndex = looks.level.sideSectors[sidedef];
    const sector = sectorIndex === undefined ? undefined : looks.level.sectors[sectorIndex];
    const sectorLook = sectorIndex === undefined ? undefined : looks.sectors[sectorIndex];
    if (!look || !sector || !sectorLook) return undefined;
    return { look, sector, light: sectorLook.light, sky: isSkyFlat(sectorLook.ceilingFlat) };
}

/** The lower step and lintel seen from `near` looking at `far`. */
function steps(
    line: Linedef,
    { from, to }: { from: Vertex; to: Vertex },
    near: SideCtx,
    far: SideCtx,
): WallPart[] {
    const parts: WallPart[] = [];
    if (far.sector.floor > near.sector.floor) {
        const rowAtTop = line.flags & LOWER_UNPEGGED ? near.sector.ceiling - far.sector.floor : 0;
        parts.push({
            from,
            to,
            bottom: near.sector.floor,
            top: far.sector.floor,
            texture: near.look.lower,
            side: near.look,
            rowAtTop,
            light: near.light,
        });
    }
    if (far.sector.ceiling < near.sector.ceiling && !(near.sky && far.sky)) {
        const height = near.sector.ceiling - far.sector.ceiling;
        const rowAtTop = line.flags & UPPER_UNPEGGED ? 0 : -height;
        parts.push({
            from,
            to,
            bottom: far.sector.ceiling,
            top: near.sector.ceiling,
            texture: near.look.upper,
            side: near.look,
            rowAtTop,
            light: near.light,
        });
    }
    return parts;
}
