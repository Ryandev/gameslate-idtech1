import { NavGraphSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { levelToNavGraph } from './nav.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

function twoRooms(...args: Parameters<typeof twoRoomsLumps>) {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps(...args)), 'test'));
    if (!map) throw new Error('no map');
    return NavGraphSchema.parse(levelToNavGraph(readLevel(map)));
}

const kinds = (g: ReturnType<typeof twoRooms>) =>
    g.links.map(l => `${l.from}->${l.to}:${l.kind}`).sort();

describe('levelToNavGraph', () => {
    it('makes one area per sector, with its outline and floor', () => {
        const g = twoRooms({ floor: 0 });
        expect(g.areas.map(a => a.floor)).toEqual([0, 0]);
        expect(g.areas[0]?.loops).toHaveLength(1);
    });

    it('links both ways across a low step', () => {
        expect(kinds(twoRooms({ floor: 24 }))).toEqual(['0->1:walk', '1->0:walk']);
    });

    it('makes a high ledge a one-way drop', () => {
        expect(kinds(twoRooms({ floor: 64 }))).toEqual(['1->0:drop']);
    });

    it('blocks an impassable line, and a gap too low to stand in', () => {
        expect(kinds(twoRooms({ floor: 0 }, { flags: 5 }))).toEqual([]);
        expect(kinds(twoRooms({ floor: 0, ceiling: 40 }))).toEqual([]);
    });

    it('treats a closed door as passable, needing the key when it is locked', () => {
        expect(kinds(twoRooms({ floor: 0, ceiling: 0 }, { special: 1 }))).toEqual([
            '0->1:door',
            '1->0:door',
        ]);
        const blue = twoRooms({ floor: 0, ceiling: 0 }, { special: 26 }).links.find(
            l => l.to === 1,
        );
        expect(blue?.requiresLabel).toBe('the blue key');
        expect(blue?.requires).toEqual({ any: [{ has: 'blue_keycard' }, { has: 'blue_skull' }] });
    });
});
