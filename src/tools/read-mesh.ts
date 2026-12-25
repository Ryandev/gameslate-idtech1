/* Test helper: a GS3D version 1 mesh (mesh.ts) read back as floors and walls, each with the atlas
 * tile it is painted with and its colour. */
import type { AtlasRect } from './atlas.js';

const HEADER_BYTES = 32;
const VERTEX_BYTES = 36;

export interface Corner {
    /** Doom's x and y, and the height */
    x: number;
    y: number;
    height: number;
}

interface Painted {
    /** the atlas key of its texture (`F:FLOOR1`, `T:WALL1`, `__white`) */
    texture: string;
    rgb: string;
    /** every corner takes the tile's middle: one colour, no pattern */
    solid: boolean;
}

export interface MeshFloor extends Painted {
    corners: Corner[];
}

export interface MeshWall extends Painted {
    from: { x: number; y: number };
    to: { x: number; y: number };
    bottom: number;
    top: number;
    /** where its texture starts, in repeats */
    vTop: number;
}

export function readMesh(
    data: Uint8Array,
    rects: ReadonlyMap<string, AtlasRect>,
): { floors: MeshFloor[]; walls: MeshWall[] } {
    const mesh = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const names = new Map([...rects].map(([name, r]) => [`${r.x},${r.y}`, name]));
    const vertex = (i: number) => {
        const o = HEADER_BYTES + i * VERTEX_BYTES;
        const at = (n: number) => mesh.getFloat32(o + n, true);
        const tile = `${mesh.getUint16(o + 20, true)},${mesh.getUint16(o + 22, true)}`;
        const hex = [28, 29, 30].map(n => mesh.getUint8(o + n).toString(16).padStart(2, '0'));
        return {
            corner: { x: at(0), height: at(4), y: at(8) },
            texture: names.get(tile) ?? `no tile at ${tile}`,
            rgb: `#${hex.join('')}`,
            v: at(16),
            solid: at(12) === 0.5 && at(16) === 0.5,
        };
    };
    const floors: MeshFloor[] = [];
    const walls: MeshWall[] = [];
    const count = mesh.getUint32(8, true);
    for (let i = 0; i < count; i += 3) {
        const three = [vertex(i), vertex(i + 1), vertex(i + 2)];
        const [first, second, third] = three;
        if (!first || !second || !third) throw new Error('a triangle is cut short');
        const { texture, rgb } = first;
        const solid = three.every(v => v.solid);
        const corners = three.map(v => v.corner);
        if (new Set(corners.map(c => c.height)).size === 1) {
            floors.push({ corners, texture, rgb, solid });
            continue;
        }
        /* a wall is two triangles: from-top, to-top, to-bottom, then the other half */
        const [from, to] = [first.corner, second.corner];
        walls.push({
            from: { x: from.x, y: from.y },
            to: { x: to.x, y: to.y },
            bottom: third.corner.height,
            top: from.height,
            vTop: first.v,
            texture,
            rgb,
            solid,
        });
        i += 3;
    }
    return { floors, walls };
}
