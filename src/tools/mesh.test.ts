import { describe, expect, it } from 'vitest';
import { packAtlas } from './atlas.js';
import { readLevel } from './level.js';
import { MeshBuilder, WHITE_KEY, surfaceKeys, type MapLooks } from './mesh.js';
import { parseSectorLooks, parseSideLooks } from './surfaces.js';
import { buildWad, squareRoomLumps } from './synthetic-wad.js';
import { DoomGraphics, type Rgba } from './textures.js';
import { findMaps, readWad } from './wad.js';

const VERTEX_BYTES = 36;
const white: Rgba = { width: 2, height: 2, pixels: new Uint8Array(16).fill(255) };

function squareRoomLooks(): MapLooks {
    const [map] = findMaps(readWad(buildWad(squareRoomLumps([])), 'test'));
    if (!map) throw new Error('no map');
    return { level: readLevel(map), sides: parseSideLooks(map), sectors: parseSectorLooks(map) };
}

describe('MeshBuilder on a square room', () => {
    const looks = squareRoomLooks();
    const atlas = packAtlas(new Map([[WHITE_KEY, white]]));
    const mesh = Buffer.from(new MeshBuilder(atlas.rects).build(looks));

    it('writes a GS3D header and one floor (2 triangles) plus four walls (2 triangles each)', () => {
        expect(mesh.subarray(0, 4).toString('latin1')).toBe('GS3D');
        const verts = mesh.readUInt32LE(8);
        expect(verts).toBe(6 + 4 * 6);
        expect(mesh.length).toBe(32 + verts * VERTEX_BYTES);
    });

    it('puts the floor at the floor height and walls up to the ceiling, x/z as Doom x/y', () => {
        const ys = Array.from({ length: mesh.readUInt32LE(8) }, (_, i) =>
            mesh.readFloatLE(32 + i * VERTEX_BYTES + 4),
        );
        expect(new Set(ys)).toEqual(new Set([16, 128]));
        const xs = Array.from({ length: 6 }, (_, i) => mesh.readFloatLE(32 + i * VERTEX_BYTES));
        expect(Math.min(...xs)).toBe(0);
        expect(Math.max(...xs)).toBe(256);
        /* the header's centre height drives the 3D pivot */
        expect(mesh.readFloatLE(20)).toBe(72);
    });

    it('names the textures it needs (the room has blank names, so only the white tile and a blank flat)', () => {
        expect([...surfaceKeys(looks)]).toEqual([WHITE_KEY, 'F:']);
    });
});

describe('DoomGraphics', () => {
    it('decodes a flat through the palette', () => {
        const palette = Buffer.alloc(768);
        palette.set([10, 20, 30], 3 * 7);
        const flat = Buffer.alloc(4096, 7);
        const wad = readWad(
            buildWad([
                { name: 'PLAYPAL', data: palette },
                { name: 'F_START' },
                { name: 'FLOOR1', data: flat },
                { name: 'F_END' },
            ]),
            'test',
        );
        const img = new DoomGraphics([wad]).flat('floor1');
        expect([img?.width, img?.height]).toEqual([64, 64]);
        expect([...(img?.pixels.subarray(0, 4) ?? [])]).toEqual([10, 20, 30, 255]);
        expect(new DoomGraphics([wad]).flat('NOPE')).toBeNull();
    });
});
