import type { Condition, NavGraph } from '@gameslate/sdk';
import { guardNotNull } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import {
    exitLabel,
    keyObjectiveLabel,
    levelFacts,
    needsText,
    routeLevel,
    secretDetail,
    type ExitNeeds,
    type KeyPlace,
    type LevelFacts,
    type LevelRoute,
} from './guide.js';
import { readLevel } from './level.js';
import { levelToLocation } from './map.js';
import type { GameNames } from '../names.js';
import {
    buildWad,
    squareRoomLumps,
    twoRoomsLumps,
    type LumpSpec,
    type RoomThing,
} from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

function levelOf(lumps: LumpSpec[]) {
    const [map] = findMaps(readWad(buildWad(lumps), 'test'));
    if (!map) throw new Error('no map');
    return readLevel(map);
}

const START: RoomThing = { x: 32, y: 32, type: 1 };
const room = (things: RoomThing[], opts: Parameters<typeof squareRoomLumps>[1] = {}) =>
    levelFacts(levelOf(squareRoomLumps([START, ...things], opts)));

/* THINGS option bits: every skill, and every skill but multiplayer only */
const ALL_SKILLS = 7;
const MULTIPLAYER_ONLY = 0x17;
/* every skill's difficulty id, Doom's then Freedoom's (names.ts, DOOM-18) */
const ALL_SKILL_IDS = ['itytd', 'hntr', 'hmp', 'uv', 'nm'].flatMap(s => [s, `freedoom_${s}`]);

describe('levelFacts: the keys, exits and secrets a map holds', () => {
    it('DOOM-13: a level with no keys has none, and its exit and start', () => {
        expect(room([], { exitSpecial: 11 })).toEqual({
            start: 0,
            keys: [],
            exits: [{ secret: false, sectors: [0], line: 1 }],
            secrets: [],
        });
    });

    it.each([
        [5, 'blue_keycard', 'blue'],
        [6, 'yellow_keycard', 'yellow'],
        [13, 'red_keycard', 'red'],
        [40, 'blue_skull', 'blue'],
        [39, 'yellow_skull', 'yellow'],
        [38, 'red_skull', 'red'],
    ])('DOOM-13: THINGS type %i is the %s, %s', (type, id, colour) => {
        expect(room([{ x: 64, y: 64, type }]).keys).toEqual([
            { id, colour, sectors: [0], things: [1], skills: ALL_SKILL_IDS },
        ]);
    });

    it('DOOM-13: lists skull keys and keycards in the inventory order, one place per key', () => {
        const keys = room([
            { x: 64, y: 64, type: 38 },
            { x: 96, y: 64, type: 40 },
            { x: 128, y: 64, type: 40 },
            { x: 160, y: 64, type: 5 },
        ]).keys;
        expect(keys.map(k => [k.id, k.things])).toEqual([
            ['blue_keycard', [4]],
            ['blue_skull', [2, 3]],
            ['red_skull', [1]],
        ]);
    });

    it('DOOM-13: leaves out a key placed for multiplayer only', () => {
        expect(room([{ x: 64, y: 64, type: 5, flags: MULTIPLAYER_ONLY }]).keys).toEqual([]);
        expect(room([{ x: 64, y: 64, type: 5, flags: ALL_SKILLS }]).keys).toHaveLength(1);
    });

    it.each([
        [11, false],
        [52, false],
        [51, true],
        [124, true],
    ])('DOOM-13: exit special %i is a secret exit: %s', (special, secret) => {
        /* a switch (11, 51) is used from its front, a line walked over (52, 124) from either side;
         * the square room's walls have only a front */
        expect(room([], { exitSpecial: special }).exits).toEqual([
            { secret, sectors: [0], line: 1 },
        ]);
    });

    it.each([
        [11, [0]],
        [52, [0, 1]],
    ])(
        'DOOM-13: exit special %i on a two-sided line is used from sectors %o',
        (special, sectors) => {
            /* the shared line's front faces the west room (0), its back the east room (1) */
            const { exits } = levelFacts(levelOf(twoRoomsLumps({ floor: 0 }, { special })));
            expect(exits).toEqual([{ secret: false, sectors, line: 3 }]);
        },
    );

    it('DOOM-13: a secret sector, vanilla or Boom, is one of the secrets', () => {
        expect(room([], { special: 9 }).secrets).toEqual([0]);
        expect(room([], { special: 0x80 }).secrets).toEqual([0]);
        expect(room([], { special: 8 }).secrets).toEqual([]);
    });

    /* the two rooms have no nodes, so every thing lies in the west room (0), whose floor is 0;
     * the shared line runs along x = 128 */
    it.each([
        ['on a ledge 40 above the east room, by the line', -40, 120, [0, 1]],
        ['as high above the east room as the player is tall', -56, 120, [0, 1]],
        ['higher above the east room than the player is tall', -57, 120, [0]],
        ['8 below the east room', 8, 120, [0, 1]],
        ['9 below the east room', 9, 120, [0]],
        ['on a ledge 40 above the east room, out of reach of the line', -40, 108, [0]],
    ])('DOOM-19: a key %s is picked up from beside it or not', (_, eastFloor, x, sectors) => {
        const level = levelOf(
            twoRoomsLumps(
                { floor: eastFloor },
                {},
                { things: [START, { x, y: 64, type: 5 }] },
            ),
        );
        expect(levelFacts(level).keys.map(k => k.sectors)).toEqual([sectors]);
    });

    it.each([
        ['too low to stand in, is pressed from beside it too', 40, [0, 1]],
        ['just tall enough to stand in, is pressed from there', 56, [0]],
    ])('DOOM-19: an exit switch in front of a room %s', (_, height, sectors) => {
        /* the shared line is an S1 exit (11) facing the west room; make the west room low */
        const level = levelOf(twoRoomsLumps({ floor: 0 }, { special: 11 }));
        const west = level.sectors[0];
        guardNotNull(west, 'no west room');
        level.sectors[0] = { ...west, floor: 0, ceiling: height };
        expect(levelFacts(level).exits).toEqual([{ secret: false, sectors, line: 3 }]);
    });

    it('DOOM-19: an exit switch in a shut alcove, or out of use range of the line beside it, is pressed from the alcove only', () => {
        const lowWest = (lumps: LumpSpec[], ceiling: number) => {
            const level = levelOf(lumps);
            const west = level.sectors[0];
            guardNotNull(west, 'no west room');
            level.sectors[0] = { ...west, floor: 0, ceiling };
            return levelFacts(level).exits.map(e => e.sectors);
        };
        /* a shut alcove (a closed door): the use trace stops at its line */
        expect(lowWest(twoRoomsLumps({ floor: 0 }, { special: 11 }), 0)).toEqual([[0]]);
        /* the switch on the west wall, 128 from the open line to the east room */
        expect(
            lowWest(twoRoomsLumps({ floor: 0 }, {}, { westWall: { special: 11, tag: 0 } }), 40),
        ).toEqual([[0]]);
    });

    it('DOOM-19: a key on the back side of its line is picked up from its front too', () => {
        const level = levelOf(
            twoRoomsLumps({ floor: -40 }, { flip: true }, { things: [START, { x: 120, y: 64, type: 5 }] }),
        );
        expect(levelFacts(level).keys.map(k => k.sectors)).toEqual([[0, 1]]);
    });

    it('DOOM-19: a low alcove on the front of a flipped exit line is pressed from behind it too', () => {
        const level = levelOf(twoRoomsLumps({ floor: 0 }, { special: 11, flip: true }));
        const east = level.sectors[1];
        guardNotNull(east, 'no east room');
        level.sectors[1] = { ...east, floor: 0, ceiling: 40 };
        expect(levelFacts(level).exits.map(e => e.sectors)).toEqual([[1, 0]]);
    });

    it.each([
        [64, [0, 1]],
        [65, [0]],
    ])('DOOM-19: an exit switch %i from the open line beside its alcove', (gapToLine, sectors) => {
        /* the switch on the west wall (x = 0); move the shared line to x = gapToLine */
        const level = levelOf(
            twoRoomsLumps({ floor: 0 }, {}, { westWall: { special: 11, tag: 0 } }),
        );
        const west = level.sectors[0];
        guardNotNull(west, 'no west room');
        level.sectors[0] = { ...west, floor: 0, ceiling: 40 };
        level.vertices[2] = { x: gapToLine, y: 128 };
        level.vertices[3] = { x: gapToLine, y: 0 };
        expect(levelFacts(level).exits.map(e => e.sectors)).toEqual([sectors]);
    });

    it('has no start on a map with no player 1 start', () => {
        expect(levelFacts(levelOf(squareRoomLumps([{ x: 64, y: 64, type: 5 }]))).start).toBe(
            undefined,
        );
    });
});

/* ---- the route, on hand-made graphs ---- */

const KEY_NEEDS: Record<string, Condition> = {
    blue: { any: [{ has: 'blue_keycard' }, { has: 'blue_skull' }] },
    yellow: { any: [{ has: 'yellow_keycard' }, { has: 'yellow_skull' }] },
    red: { any: [{ has: 'red_keycard' }, { has: 'red_skull' }] },
};

/** Areas 0..n-1 in a row; `doors[i]` is the key colour the way from i to i+1 needs ('' for none). */
function corridor(doors: string[]): NavGraph {
    const links = doors.flatMap((colour, i) => {
        const requires = colour ? { requires: KEY_NEEDS[colour] } : {};
        const base = { a: [0, 0] as [number, number], b: [0, 1] as [number, number] };
        return [
            { from: i, to: i + 1, kind: 'door' as const, ...base, ...requires },
            { from: i + 1, to: i, kind: 'door' as const, ...base, ...requires },
        ];
    });
    return {
        schemaVersion: 1,
        areas: Array.from({ length: doors.length + 1 }, () => ({ floor: 0, loops: [] })),
        links,
    };
}

const key = (id: KeyPlace['id'], sector: number): KeyPlace => ({
    id,
    colour: id.startsWith('blue') ? 'blue' : id.startsWith('yellow') ? 'yellow' : 'red',
    sectors: [sector],
    things: [sector],
    skills: [],
});

const facts = (over: Partial<LevelFacts>): LevelFacts => ({
    start: 0,
    keys: [],
    exits: [],
    secrets: [],
    ...over,
});
const exitAt = (sector: number, secret = false) => ({ secret, sectors: [sector], line: 0 });
const ids = (keys: readonly KeyPlace[]) => keys.map(k => k.id);

describe('routeLevel: the keys in order and what each exit needs', () => {
    it('DOOM-13: a level with no keys needs none for its exit', () => {
        const route = routeLevel(corridor(['', '']), facts({ exits: [exitAt(2)] }));
        expect(route).toEqual({
            keys: [],
            exit: { kind: 'keys', colours: [] },
            secretExit: undefined,
        });
    });

    it('DOOM-13: takes the keys in the order the doors allow, whatever order the map lists them', () => {
        /* blue lies in 1, behind nothing; yellow in 2, behind the blue door; exit behind yellow */
        const route = routeLevel(
            corridor(['', 'blue', 'yellow']),
            facts({ keys: [key('yellow_keycard', 2), key('blue_keycard', 1)], exits: [exitAt(3)] }),
        );
        expect(ids(route.keys)).toEqual(['blue_keycard', 'yellow_keycard']);
        expect(route.exit).toEqual({ kind: 'keys', colours: ['blue', 'yellow'] });
    });

    it('DOOM-13: takes the nearer of two keys in reach first', () => {
        const route = routeLevel(
            corridor(['', '']),
            facts({ keys: [key('blue_keycard', 2), key('red_keycard', 1)] }),
        );
        expect(ids(route.keys)).toEqual(['red_keycard', 'blue_keycard']);
    });

    it('DOOM-13: a key placed twice is as near as its nearer copy', () => {
        const blue = { ...key('blue_keycard', 3), sectors: [3, 1] };
        const route = routeLevel(
            corridor(['', '', '']),
            facts({ keys: [blue, key('red_keycard', 2)] }),
        );
        expect(ids(route.keys)).toEqual(['blue_keycard', 'red_keycard']);
    });

    it('DOOM-13: puts the keys the exit needs first and names only those', () => {
        /* red is nearer but opens nothing on the way; the exit is behind the blue door */
        const route = routeLevel(
            corridor(['', 'blue']),
            facts({ keys: [key('red_keycard', 0), key('blue_keycard', 1)], exits: [exitAt(2)] }),
        );
        expect(ids(route.keys)).toEqual(['blue_keycard', 'red_keycard']);
        expect(route.exit).toEqual({ kind: 'keys', colours: ['blue'] });
    });

    it('DOOM-13: takes the walk’s keys over the graph’s, each exit its own, and the graph’s where the walk can’t tell', () => {
        /* on the graph blue opens the way; the walk says yellow, then blue, whose switch it is behind */
        const graph = corridor(['', 'blue']);
        const at = facts({
            keys: [key('blue_keycard', 1), key('yellow_keycard', 0)],
            exits: [exitAt(2), exitAt(1, true)],
        });
        const both = routeLevel(graph, at, { exit: ['yellow_keycard', 'blue_keycard'] });
        expect(both.exit).toEqual({ kind: 'keys', colours: ['blue', 'yellow'] });
        expect(ids(both.keys)).toEqual(['yellow_keycard', 'blue_keycard']);
        expect(both.secretExit).toEqual({ kind: 'keys', colours: [] });
        const secret = routeLevel(graph, at, { secretExit: ['yellow_keycard'] });
        expect(secret.exit).toEqual({ kind: 'keys', colours: ['blue'] });
        expect(secret.secretExit).toEqual({ kind: 'keys', colours: ['yellow'] });
    });

    it('DOOM-13: a skull key opens its colour as a keycard does', () => {
        const route = routeLevel(
            corridor(['', 'red']),
            facts({ keys: [key('red_skull', 1)], exits: [exitAt(2)] }),
        );
        expect(route.exit).toEqual({ kind: 'keys', colours: ['red'] });
    });

    it('DOOM-13: gives the secret exit its own needs', () => {
        const route = routeLevel(
            corridor(['', 'blue', 'red']),
            facts({
                keys: [key('blue_keycard', 1), key('red_keycard', 2)],
                exits: [exitAt(1), exitAt(3, true)],
            }),
        );
        expect(route.exit).toEqual({ kind: 'keys', colours: [] });
        expect(route.secretExit).toEqual({ kind: 'keys', colours: ['blue', 'red'] });
    });

    it("DOOM-13: says it doesn't know what an exit needs when no set of keys reaches it", () => {
        /* the yellow door has no yellow key anywhere */
        const route = routeLevel(
            corridor(['', 'yellow']),
            facts({ keys: [key('blue_keycard', 1)], exits: [exitAt(2)] }),
        );
        expect(route.exit).toEqual({ kind: 'unknown' });
        expect(ids(route.keys)).toEqual(['blue_keycard']);
    });

    it("DOOM-13: keeps a key it can't reach, last", () => {
        const route = routeLevel(
            corridor(['yellow', '']),
            facts({ keys: [key('blue_keycard', 2), key('red_keycard', 0)] }),
        );
        expect(ids(route.keys)).toEqual(['red_keycard', 'blue_keycard']);
        expect(route.exit).toBeUndefined();
    });

    it('DOOM-13: with no player start, keeps the map order and knows no needs', () => {
        const route = routeLevel(
            corridor(['']),
            facts({ start: undefined, keys: [key('red_keycard', 1)], exits: [exitAt(1)] }),
        );
        expect(route).toEqual({
            keys: [key('red_keycard', 1)],
            exit: { kind: 'unknown' },
            secretExit: undefined,
        });
    });
});

describe("the guide's templates", () => {
    const NEEDS_ROWS: Array<[ExitNeeds, string | undefined]> = [
        [{ kind: 'keys', colours: [] }, 'no key needed'],
        [{ kind: 'keys', colours: ['blue'] }, 'needs the blue key'],
        [{ kind: 'keys', colours: ['blue', 'red'] }, 'needs the blue and red keys'],
        [
            { kind: 'keys', colours: ['blue', 'yellow', 'red'] },
            'needs the blue, yellow and red keys',
        ],
        [{ kind: 'unknown' }, undefined],
    ];
    it.each(NEEDS_ROWS)('DOOM-13: %o reads "%s"', (needs, text) => {
        expect(needsText(needs)).toBe(text);
    });

    const EXIT_ROWS: Array<[Pick<LevelRoute, 'exit' | 'secretExit'>, string | undefined]> = [
        [
            { exit: { kind: 'keys', colours: ['red'] }, secretExit: undefined },
            'Reach the exit (needs the red key)',
        ],
        [{ exit: { kind: 'unknown' }, secretExit: undefined }, 'Reach the exit'],
        [
            {
                exit: { kind: 'keys', colours: [] },
                secretExit: { kind: 'keys', colours: ['blue'] },
            },
            'Reach the exit (no key needed) or the secret exit (needs the blue key)',
        ],
        [{ exit: undefined, secretExit: { kind: 'unknown' } }, 'Reach the secret exit'],
        [{ exit: undefined, secretExit: undefined }, undefined],
    ];
    it.each(EXIT_ROWS)('DOOM-13: exits %o read "%s"', (route, label) => {
        expect(exitLabel(route)).toBe(label);
    });

    it('DOOM-13: a key says how many doors it opens, and nothing when none', () => {
        expect(keyObjectiveLabel('blue_skull', 0, 'doom')).toBe('Get the Blue Skull Key');
        expect(keyObjectiveLabel('red_keycard', 1, 'doom')).toBe(
            'Get the Red Keycard (opens 1 door)',
        );
        expect(keyObjectiveLabel('yellow_keycard', 3, 'doom')).toBe(
            'Get the Yellow Keycard (opens 3 doors)',
        );
    });

    it("DOOM-18: a key's row names it as Freedoom does in a Freedoom game", () => {
        expect(keyObjectiveLabel('blue_skull', 0, 'freedoom')).toBe('Get the Blue Skeleton Key');
        expect(keyObjectiveLabel('red_keycard', 2, 'freedoom')).toBe(
            'Get the Red Passcard (opens 2 doors)',
        );
    });

    it.each([
        ['About 12 m west of the Medikit. Secret 2 of 5 on this map (sector 40). Through a door (press Use).', 'About 12 m west of the Medikit'],
        ['Right by the Shotgun. Secret 1 of 1 on this map (sector 3).', 'Right by the Shotgun'],
        ['No notable pin outside it to place it by; its marker shows where. Secret 1 of 2 on this map (sector 3).', undefined],
    ])("DOOM-37: a secret's row says where it is from its pin's description: %s", (context, detail) =>
        expect(secretDetail(context)).toBe(detail),
    );

    it("DOOM-37: fails loud when a secret's description no longer says where it is", () => {
        expect(() => secretDetail('Somewhere. Secret 1 of 1 on this map (sector 3).')).toThrow(
            /doesn't say where/,
        );
    });
});

describe("a map's location carries its guide", () => {
    const locationOf = (lumps: LumpSpec[], id = 'freedoom2.map01', names: GameNames = 'doom') =>
        levelToLocation(levelOf(lumps), { id, names }).location;
    const pinsOf = (loc: ReturnType<typeof locationOf>) =>
        (loc.map?.layers ?? []).flatMap(l => l.landmarks);

    it('DOOM-13, DOOM-15: keys, the exit and secrets as objectives ticked by flags naming the map', () => {
        const loc = locationOf(
            squareRoomLumps([START, { x: 128, y: 128, type: 40 }], { exitSpecial: 51, special: 9 }),
        );
        expect(loc.objectives).toEqual([
            {
                id: 'freedoom2.map01.key.blue_skull',
                label: 'Get the Blue Skull Key',
                completedByFlags: ['freedoom2.map01.key_done.blue_skull'],
            },
            {
                id: 'freedoom2.map01.exit',
                label: 'Reach the secret exit (no key needed)',
                completedByFlags: ['freedoom2.map01.finished'],
            },
            {
                id: 'freedoom2.map01.secret.0',
                label: 'Find secret 1 of 1',
                completedByFlags: ['freedoom2.map01.secret_found.0'],
            },
        ]);
        /* DOOM-37: "On Map" finds every row's pin by its objective */
        expect(
            pinsOf(loc)
                .filter(p => p.requiresObjective)
                .map(p => [p.label, p.requiresObjective]),
        ).toEqual([
            ['Blue Skull Key', 'freedoom2.map01.key.blue_skull'],
            ['Secret Exit', 'freedoom2.map01.exit'],
            ['Secret', 'freedoom2.map01.secret.0'],
        ]);
    });

    it('DOOM-13: a key placed on some skills only is a row on those skills only', () => {
        /* THINGS bits: 0x1 easy skills (1-2), 0x4 hard (4-5); a second blue key on medium (0x2) */
        const loc = locationOf(
            squareRoomLumps([
                START,
                { x: 128, y: 128, type: 5, flags: 0x1 },
                { x: 160, y: 128, type: 40, flags: 0x4 },
                { x: 192, y: 128, type: 40, flags: 0x2 },
            ]),
        );
        expect(loc.objectives?.map(o => [o.id, o.difficulties])).toEqual([
            ['freedoom2.map01.key.blue_keycard', ['itytd', 'freedoom_itytd', 'hntr', 'freedoom_hntr']],
            ['freedoom2.map01.key.blue_skull', ['hmp', 'freedoom_hmp', 'uv', 'freedoom_uv', 'nm', 'freedoom_nm']],
        ]);
        const always = locationOf(squareRoomLumps([START, { x: 128, y: 128, type: 5 }]));
        expect(always.objectives?.[0]).not.toHaveProperty('difficulties');
        /* its pin names no objective: the core would hide it wherever the skill isn't read */
        expect(pinsOf(loc).filter(p => p.requiresObjective)).toEqual([]);
    });

    it('DOOM-13: a level with nothing to do lists no objectives', () => {
        expect(locationOf(squareRoomLumps([START]))).not.toHaveProperty('objectives');
    });

    it("DOOM-14: a key's pin links the doors its colour opens, and each door links back", () => {
        const loc = locationOf(
            twoRoomsLumps(
                { floor: 0, ceiling: 0 },
                { special: 26 },
                { things: [{ x: 32, y: 96, type: 5 }] },
            ),
        );
        const pins = pinsOf(loc);
        const card = pins.find(p => p.label === 'Blue Keycard');
        const door = pins.find(p => p.label === 'Blue Key Door');
        expect(card?.links).toEqual([{ label: 'Opens', to: door?.id }]);
        expect(door?.links).toContainEqual({ label: 'Opened with', to: card?.id });
        expect(loc.objectives?.[0]?.label).toBe('Get the Blue Keycard (opens 1 door)');
        /* a red key opens no blue door */
        const red = pinsOf(
            locationOf(
                twoRoomsLumps(
                    { floor: 0, ceiling: 0 },
                    { special: 26 },
                    { things: [{ x: 32, y: 96, type: 13 }] },
                ),
            ),
        ).find(p => p.label === 'Red Keycard');
        expect(red).not.toHaveProperty('links');
    });

    it('DOOM-13, DOOM-14: a door two colours open counts and links for each key', () => {
        /* a yellow face (27) and the west wall's blue switch (133) both open the east room */
        const loc = locationOf(
            twoRoomsLumps(
                { floor: 0, ceiling: 0, tag: 7 },
                { special: 27 },
                {
                    things: [
                        { x: 32, y: 96, type: 5 },
                        { x: 96, y: 96, type: 6 },
                    ],
                    westWall: { special: 133, tag: 7 },
                },
            ),
        );
        expect(loc.objectives?.slice(0, 2).map(o => o.label)).toEqual([
            'Get the Blue Keycard (opens 1 door)',
            'Get the Yellow Keycard (opens 1 door)',
        ]);
        const door = pinsOf(loc).find(p => p.category === 'doors');
        expect(door?.links?.filter(l => l.label === 'Opened with')).toHaveLength(2);
    });
});
