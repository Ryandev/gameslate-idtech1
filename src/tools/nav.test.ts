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

    it('DOOM-13: a door only a locked switch opens needs that key, as a locked door does', () => {
        /* the east room is a door (tag 7) that the west wall's S1 blue-locked switch (133) opens */
        const east = (special: number) =>
            twoRooms({ floor: 0, ceiling: 0, tag: 7 }, {}, { westWall: { special, tag: 7 } })
                .links.find(l => l.to === 1);
        expect(east(133)?.requiresLabel).toBe('the blue key');
        expect(east(133)?.requires).toEqual({
            any: [{ has: 'blue_keycard' }, { has: 'blue_skull' }],
        });
        /* an unlocked switch (S1 open door, 103) needs nothing */
        expect(east(103)).not.toHaveProperty('requires');
    });

    it('DOOM-13: a door a locked switch opens needs no key when a plain door face opens it too', () => {
        const east = twoRooms(
            { floor: 0, ceiling: 0, tag: 7 },
            { special: 1 },
            { westWall: { special: 133, tag: 7 } },
        ).links.find(l => l.to === 1);
        expect(east?.kind).toBe('door');
        expect(east).not.toHaveProperty('requires');
    });

    it('DOOM-13: a door two colours of locked opener open takes either key', () => {
        const east = twoRooms(
            { floor: 0, ceiling: 0, tag: 7 },
            { special: 27 },
            { westWall: { special: 133, tag: 7 } },
        ).links.find(l => l.to === 1);
        /* in the order of the lines: the west wall's switch comes first */
        expect(east?.requiresLabel).toBe('the blue key or the yellow key');
        expect(east?.requires).toEqual({
            any: [
                { any: [{ has: 'blue_keycard' }, { has: 'blue_skull' }] },
                { any: [{ has: 'yellow_keycard' }, { has: 'yellow_skull' }] },
            ],
        });
    });

    it('DOOM-13: an unlocked lift on the same tag as a locked switch needs no key', () => {
        /* walk-over lift (88) on the shared line, tagged like the blue switch's door */
        const east = twoRooms(
            { floor: 0, ceiling: 0, tag: 7 },
            { special: 88, tag: 7 },
            { westWall: { special: 133, tag: 7 } },
        ).links.find(l => l.to === 1);
        expect(east).not.toHaveProperty('requires');
    });

    it('DOOM-13: the way out of a locked door sector is locked too', () => {
        const g = twoRooms({ floor: 0, ceiling: 0, tag: 7 }, {}, { westWall: { special: 133, tag: 7 } });
        const back = g.links.find(l => l.from === 1 && l.to === 0);
        expect(back?.requiresLabel).toBe('the blue key');
    });

    it('DOOM-13: a teleporter aimed into a locked door sector does not unlock it', () => {
        /* walk-over teleport (97) on the shared line, tagged like the blue switch's door */
        const east = twoRooms(
            { floor: 0, ceiling: 0, tag: 7 },
            { special: 97, tag: 7 },
            { westWall: { special: 133, tag: 7 } },
        ).links.find(l => l.from === 0 && l.to === 1 && l.kind === 'door');
        expect(east?.requiresLabel).toBe('the blue key');
    });

    /* Boom's generalized locked door opened by hand (DR), key field 0: any key */
    const ANY_KEY_DOOR = 0x3806;
    it('DOOM-13: a door any key opens takes any key, even beside a blue switch', () => {
        const any = (wall: number) =>
            twoRooms(
                { floor: 0, ceiling: 0, tag: 7 },
                { special: ANY_KEY_DOOR },
                { westWall: { special: wall, tag: 7 } },
            ).links.find(l => l.to === 1);
        expect(any(0)?.requiresLabel).toBe('a key');
        expect(any(133)?.requiresLabel).toBe('a key');
    });
});
