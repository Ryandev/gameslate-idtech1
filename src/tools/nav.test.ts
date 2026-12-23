import { evaluate, NavGraphSchema, type Condition } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { levelToNavGraph } from './nav.js';
import { switchNeeds } from './switch-needs.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

function twoRooms(...args: Parameters<typeof twoRoomsLumps>) {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps(...args)), 'test'));
    if (!map) throw new Error('no map');
    return NavGraphSchema.parse(levelToNavGraph(readLevel(map)));
}

/* a colour's keycard and skull key, under Doom's ids and Freedoom's (names.ts, DOOM-18) */
const keyOf = (colour: string) => ({
    any: [
        { has: `${colour}_keycard` },
        { has: `freedoom_${colour}_keycard` },
        { has: `${colour}_skull` },
        { has: `freedoom_${colour}_skull` },
    ],
});
const EITHER_GAMES_KEY = { blue: keyOf('blue'), yellow: keyOf('yellow') };

/* a link's key requirement, for a player holding `inventory` */
const holdingIn = (requires: Condition, inventory: string[]) =>
    evaluate(requires, {
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: '',
        position: null,
        objectives: {},
        flags: {},
        inventory,
    });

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
        expect(blue?.requires).toEqual(EITHER_GAMES_KEY.blue);
    });

    it("DOOM-18: a locked door opens to the key Freedoom names apart, as to Doom's", () => {
        const requires = twoRooms({ floor: 0, ceiling: 0 }, { special: 26 }).links.find(
            l => l.to === 1,
        )?.requires;
        if (!requires) throw new Error('the blue door needs no key');
        const holding = (inventory: string[]) => holdingIn(requires, inventory);
        expect(holding(['freedoom_blue_keycard'])).toBe('met');
        expect(holding(['freedoom_blue_skull'])).toBe('met');
        expect(holding(['blue_keycard'])).toBe('met');
        expect(holding(['freedoom_red_keycard'])).toBe('unmet');
    });

    it('DOOM-19: a lift resting shut against its ceiling lowers to let the player on and off', () => {
        /* the east room is a lift (tag 7, the west wall's SR lift switch, 62) whose floor rests
         * at its ceiling: only lowered, to the west room's floor, is there room to stand */
        const lift = (special: number) =>
            twoRooms({ floor: 160, ceiling: 160, tag: 7 }, {}, { westWall: { special, tag: 7 } });
        expect(kinds(lift(62))).toEqual(['0->1:lift', '1->0:lift']);
        /* the same sector with no lift trigger is a wall */
        expect(kinds(lift(0))).toEqual([]);
    });

    it('DOOM-19: a lift goes no higher than it rests', () => {
        /* the east lift rests 100 below the west room: lowering it never lifts the player up */
        const lift = twoRooms(
            { floor: -100, ceiling: 160, tag: 7 },
            {},
            { westWall: { special: 62, tag: 7 } },
        );
        expect(kinds(lift)).toEqual(['0->1:drop']);
    });

    it('DOOM-19: stepping on or off a lift at rest is a walk or a drop, not a lift ride', () => {
        const lift = twoRooms(
            { floor: 64, ceiling: 160, tag: 7 },
            {},
            { westWall: { special: 62, tag: 7 } },
        );
        expect(kinds(lift)).toEqual(['0->1:lift', '1->0:drop']);
    });

    it('DOOM-13: a door only a locked switch opens needs that key, as a locked door does', () => {
        /* the east room is a door (tag 7) that the west wall's S1 blue-locked switch (133) opens */
        const east = (special: number) =>
            twoRooms(
                { floor: 0, ceiling: 0, tag: 7 },
                {},
                { westWall: { special, tag: 7 } },
            ).links.find(l => l.to === 1);
        expect(east(133)?.requiresLabel).toBe('the blue key');
        expect(east(133)?.requires).toEqual(EITHER_GAMES_KEY.blue);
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
            any: [EITHER_GAMES_KEY.blue, EITHER_GAMES_KEY.yellow],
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
        const g = twoRooms(
            { floor: 0, ceiling: 0, tag: 7 },
            {},
            { westWall: { special: 133, tag: 7 } },
        );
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

    it("DOOM-18: a door any key opens takes either game's key", () => {
        const requires = twoRooms({ floor: 0, ceiling: 0 }, { special: ANY_KEY_DOOR }).links.find(
            l => l.to === 1,
        )?.requires;
        if (!requires) throw new Error('the any-key door needs no key');
        expect(holdingIn(requires, ['freedoom_red_skull'])).toBe('met');
        expect(holdingIn(requires, ['yellow_keycard'])).toBe('met');
        expect(holdingIn(requires, [])).toBe('unmet');
    });
});

describe('levelToNavGraph with switches', () => {
    /* two rooms with the way between them moved by the west wall's switch (tag 7) */
    function wayEast(
        special: number,
        east: Partial<Parameters<typeof twoRoomsLumps>[0]> = {},
        line: Parameters<typeof twoRoomsLumps>[1] = {},
    ) {
        const [map] = findMaps(
            readWad(
                buildWad(
                    twoRoomsLumps({ floor: 0, ceiling: 0, tag: 7, ...east }, line, {
                        westWall: { special, tag: 7 },
                    }),
                ),
                'test',
            ),
        );
        if (!map) throw new Error('no map');
        const level = readLevel(map);
        const graph = NavGraphSchema.parse(levelToNavGraph(level, switchNeeds(level, 'm1')));
        const link = graph.links.find(l => l.to === 1);
        if (!link) throw new Error('no way east');
        return link;
    }
    const passes = (requires: Condition | undefined, flags: Record<string, boolean>) =>
        requires &&
        evaluate(requires, {
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: '',
            position: null,
            objectives: {},
            flags,
            inventory: [],
        });

    it('DOOM-26: a door only a one-time switch opens needs it, until it is used', () => {
        /* S1 open door */
        const { requires, requiresLabel } = wayEast(103);
        expect(requiresLabel).toBe('a Door Switch');
        expect(passes(requires, { 'm1.switch_used.0': false, switches_unread: false })).toBe(
            'unmet',
        );
        expect(passes(requires, { 'm1.switch_used.0': true })).toBe('met');
        /* another map's switch says nothing about this one */
        expect(passes(requires, { 'm2.switch_used.0': true })).toBe('unknown');
    });

    it("DOOM-26: a route asks for no switch where the engine's aren't read", () => {
        expect(passes(wayEast(103).requires, { switches_unread: true })).toBe('met');
    });

    it('DOOM-26: a floor out of reach needs its switch, by the name its pin has', () => {
        /* S1 lower floor to the highest beside it (102), on a ledge too high to climb; and a
         * generalized floor a shot moves once (G1, 0x6004) */
        const ledge = { floor: 100, ceiling: 260 };
        expect(wayEast(102, ledge).requiresLabel).toBe('a Floor Switch');
        expect(wayEast(0x6004, ledge).requiresLabel).toBe('a Shootable Switch');
    });

    it('DOOM-26: a way open at rest, or that anything else opens too, needs no switch', () => {
        expect(wayEast(102, { floor: 0, ceiling: 160 })).not.toHaveProperty('requires');
        /* an SR switch (63), which works again and again */
        expect(wayEast(63)).not.toHaveProperty('requires');
        /* a plain door face (1), and a W1 line (2), on the shared line */
        expect(wayEast(103, {}, { special: 1 })).not.toHaveProperty('requires');
        expect(wayEast(103, {}, { special: 2, tag: 7 })).not.toHaveProperty('requires');
    });

    it('DOOM-26: a door two one-time switches open takes either, and one behind a key asks for the key', () => {
        const either = wayEast(103, {}, { special: 102, tag: 7 });
        expect(either.requiresLabel).toBe('a Door Switch or a Floor Switch');
        expect(passes(either.requires, { 'm1.switch_used.3': true })).toBe('met');
        /* S1 blue door */
        expect(wayEast(133).requiresLabel).toBe('the blue key');
    });

    it("DOOM-26: the level guide's graph counts every switch as used", () => {
        const east = twoRooms(
            { floor: 0, ceiling: 0, tag: 7 },
            {},
            { westWall: { special: 103, tag: 7 } },
        ).links.find(l => l.to === 1);
        expect(east).toBeDefined();
        expect(east).not.toHaveProperty('requires');
    });
});
