import fs from 'node:fs';
import path from 'node:path';
import type { GameState, MapLandmark } from '@mabelguide/sdk';
import { evaluate, guardNotNull } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { KEY_COLOURS } from '../guide-flags.js';
import { failWithoutWadUnderGolden } from './golden-run.js';
import { readLevel, type Level } from './level.js';
import { levelToLocation } from './map.js';
import { ALL_SKILLS } from './pins.js';
import { exitKeysOf, findRouteNext, planRoute, type LevelRoutePlan, type RouteStep } from './route.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

const HMP = 'hmp';
const HMP_ONLY = 0x2;
const BLUE_KEYCARD = 5;
const YELLOW_KEYCARD = 6;
const BLUE_DOOR = 26;
const RAISE_FLOOR = 18; /* S1 */
const CLOSE_DOOR = 50; /* S1 */
const EXIT_SWITCH = 11;

const stateOf = (flags: Record<string, boolean>, difficulty = HMP): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'm',
    position: null,
    objectives: {},
    flags,
    difficulty,
});

function pinsOf(level: Level, id: string): MapLandmark[] {
    const { location } = levelToLocation(level, { id, names: 'freedoom' });
    return (location.map?.layers ?? []).flatMap(l => l.landmarks);
}

/** Two rooms, the start in the west one; the exit is the east room's far wall. */
function twoRooms(...lumps: Parameters<typeof twoRoomsLumps>) {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps(...lumps)), 'test'));
    guardNotNull(map, 'no map');
    const level = readLevel(map);
    const wall = level.linedefs[5];
    guardNotNull(wall, 'no east wall');
    level.linedefs[5] = { ...wall, special: EXIT_SWITCH };
    return level;
}

const planOf = (level: Level, skill = HMP) =>
    planRoute(level, { mapId: 'm', pins: pinsOf(level, 'm'), skill });
const pinIds = (plan: LevelRoutePlan | null) => plan?.steps.map(s => s.pinId);

const SHUT = { floor: 0, ceiling: 0 };
const SWITCH_IN_THE_WALL = { westWall: { special: RAISE_FLOOR, tag: 7 } };
const lockedRoom = (key = BLUE_KEYCARD, flags?: number) =>
    twoRooms(SHUT, { special: BLUE_DOOR }, { things: [{ x: 32, y: 64, type: key, ...(flags ? { flags } : {}) }] });

describe("DOOM-36: a level's route", () => {
    it('is the key, its door, then the exit', () => {
        expect(planOf(lockedRoom())?.steps).toEqual([
            { kind: 'key', pinId: 'item_blue_keycard', done: { flag: 'm.key_done.blue_keycard' } },
            { kind: 'door', pinId: 'door_1', done: { flag: 'm.door_opened.1' } },
            { kind: 'exit', pinId: 'exit_5', done: { flag: 'm.finished' } },
        ]);
    });

    it('names the switch that opens the way, which the route graph takes as pressed', () => {
        const level = twoRooms(
            { floor: 64, tag: 7 },
            {},
            SWITCH_IN_THE_WALL,
        );
        expect(planOf(level)?.steps).toEqual([
            { kind: 'switch', pinId: 'switch_0', done: { flag: 'm.switch_used.0' } },
            { kind: 'exit', pinId: 'exit_5', done: { flag: 'm.finished' } },
        ]);
    });

    it('leaves out what the player gets past without: a key and a switch nothing on the way needs', () => {
        const level = twoRooms(
            { floor: 0, tag: 7 },
            {},
            {
                things: [{ x: 32, y: 64, type: BLUE_KEYCARD }],
                westWall: { special: RAISE_FLOOR, tag: 7 },
            },
        );
        expect(pinIds(planOf(level))).toEqual(['exit_5']);
    });

    it('is none where no step gets there: the wrong key, a key this skill leaves out, no exit, no start', () => {
        expect(planOf(lockedRoom(YELLOW_KEYCARD))).toBeNull();
        expect(planOf(lockedRoom(BLUE_KEYCARD, HMP_ONLY), 'uv')).toBeNull();
        expect(planOf(lockedRoom(BLUE_KEYCARD, HMP_ONLY), HMP)).not.toBeNull();
        const noExit = lockedRoom();
        noExit.linedefs = noExit.linedefs.map(l => (l.special === EXIT_SWITCH ? { ...l, special: 0 } : l));
        expect(planOf(noExit)).toBeNull();
        const noStart = lockedRoom();
        const pins = pinsOf(noStart, 'm');
        noStart.things = noStart.things.filter(t => t.type !== 1);
        expect(planRoute(noStart, { mapId: 'm', pins, skill: HMP })).toBeNull();
    });
});

it('DOOM-36: is none through a door that is only ever closed from elsewhere', () => {
    const level = twoRooms({ ...SHUT, tag: 7 }, {}, { westWall: { special: CLOSE_DOOR, tag: 7 } });
    expect(planOf(level)).toBeNull();
});

const exitRow = (level: Level): string | undefined =>
    levelToLocation(level, { id: 'm', names: 'freedoom' }).location.objectives?.find(o => o.id === 'm.exit')?.label;

describe("DOOM-13: the keys an exit's row names", () => {
    const keysOf = (level: Level) => exitKeysOf(level, { mapId: 'm', pins: pinsOf(level, 'm') });

    it('are those the walk needs, whatever other keys lie about', () => {
        expect(keysOf(lockedRoom())).toEqual({ exit: ['blue_keycard'], secretExit: undefined });
        const open = twoRooms({ floor: 0 }, {}, { things: [{ x: 32, y: 64, type: BLUE_KEYCARD }] });
        expect(keysOf(open).exit).toEqual([]);
        expect(exitRow(open)).toBe('Reach the exit (no key needed)');
    });

    it('are none, not unknown, behind a switch alone', () => {
        expect(keysOf(twoRooms({ floor: 64, tag: 7 }, {}, SWITCH_IN_THE_WALL)).exit).toEqual([]);
    });

    it('are taken on the skills that have the key, and unknown where no skill gets there', () => {
        expect(keysOf(lockedRoom(BLUE_KEYCARD, HMP_ONLY)).exit).toEqual(['blue_keycard']);
        expect(keysOf(lockedRoom(YELLOW_KEYCARD)).exit).toBeUndefined();
    });

    it('are unknown for a level with no start, whose row then says nothing of keys', () => {
        const noStart = lockedRoom();
        noStart.things = noStart.things.filter(t => t.type !== 1);
        expect(keysOf(noStart)).toEqual({});
        expect(exitRow(noStart)).toBe('Reach the exit');
    });
});

describe('DOOM-36: what is next', () => {
    const step = (id: string): RouteStep => ({ kind: 'switch', pinId: id, done: { flag: id } });
    const steps = [step('a'), step('b'), step('c')];
    it.each<[string, Record<string, boolean>, string | undefined]>([
        ['nothing done', { a: false, b: false, c: false }, 'a'],
        ['the first already held or done', { a: true, b: false, c: false }, 'b'],
        ['done out of order', { a: false, b: true, c: false }, 'a'],
        ['a later one done too', { a: true, b: true, c: false }, 'c'],
        ['all done', { a: true, b: true, c: true }, undefined],
        ['the next not told by the game', { a: true, c: false }, undefined],
        ['nothing told', {}, undefined],
    ])('%s', (_, flags, next) => expect(findRouteNext(steps, stateOf(flags))?.pinId).toBe(next));

    it('is none for a step the game keeps no record of, and for no route', () => {
        expect(findRouteNext([{ kind: 'switch', pinId: 'a' }, step('b')], stateOf({ b: false }))).toBeNull();
        expect(findRouteNext([], stateOf({}))).toBeNull();
    });

    it('is the player’s own in co-op: what the other marine holds changes nothing', () => {
        const state = stateOf({ a: false, b: false, c: false });
        const coop: GameState = { ...state, partners: [{ player: 2, locationId: 'm' }] };
        expect(findRouteNext(steps, coop)).toEqual(findRouteNext(steps, state));
    });
});

const WAD = process.env.FREEDOOM2_WAD;
failWithoutWadUnderGolden(WAD);

/*
 * The levels with no route: three (E2M8, E3M8, MAP30) have no exit to walk to, a boss's death ends them; on the rest the
 * walk is stopped by what the map's lines don't tell (a gap to run across, a floor a boss's death lowers).
 */
const NO_ROUTE = {
    freedoom1: ['E1M3', 'E1M7', 'E1M8', 'E2M5', 'E2M6', 'E2M8', 'E3M2', 'E3M3', 'E3M4', 'E3M7', 'E3M8', 'E4M1', 'E4M3', 'E4M8'],
    freedoom2: ['MAP01', 'MAP09', 'MAP11', 'MAP13', 'MAP17', 'MAP19', 'MAP20', 'MAP21', 'MAP26', 'MAP30'],
};

/** Every set of done steps a player can come to, in whatever order the map allows. */
function* waysToPlay(plan: LevelRoutePlan): Generator<number[]> {
    const seen = new Set(['']);
    const queue: number[][] = [[]];
    for (const done of queue) {
        yield done;
        for (const i of plan.steps.keys()) {
            if (done.includes(i) || !plan.reaches(i, done)) continue;
            const next = [...done, i].sort((a, b) => a - b);
            if (seen.has(next.join())) continue;
            seen.add(next.join());
            queue.push(next);
        }
    }
}

/* everything the player can do who never does this one */
function playedWithout(plan: LevelRoutePlan, left: number): number[] {
    const done: number[] = [];
    for (;;) {
        const next = [...plan.steps.keys()].find(
            i => i !== left && !done.includes(i) && plan.reaches(i, done),
        );
        if (next === undefined) return done;
        done.push(next);
    }
}

/* the flags a live level would send with these steps done */
function flagsWith(plan: LevelRoutePlan, done: readonly number[]): Record<string, boolean> {
    const flags: Record<string, boolean> = {};
    plan.steps.forEach((s, i) => {
        const names = [...JSON.stringify(s.done).matchAll(/"flag":"([^"]+)"/g)].map(m => m[1] ?? '');
        names.forEach((name, n) => (flags[name] ||= done.includes(i) && n === 0));
    });
    return flags;
}

function problemsOf(plan: LevelRoutePlan, pins: readonly MapLandmark[], skill: string): string[] {
    const problems: string[] = [];
    const all = [...plan.steps.keys()];
    const exit = all.length - 1;
    if (plan.steps[exit]?.kind !== 'exit') problems.push('does not end at the exit');
    for (const [i, s] of plan.steps.entries()) {
        const pin = pins.find(p => p.id === s.pinId);
        if (!pin) problems.push(`no pin ${s.pinId}`);
        else if (pin.hiddenWhen && evaluate(pin.hiddenWhen, stateOf({}, skill)) !== 'unmet')
            problems.push(`${s.pinId} is not there on ${skill}`);
        if (!s.done) problems.push(`${s.pinId} is never known to be done`);
        /* and it is needed: the exit can't be reached without it */
        if (i !== exit && playedWithout(plan, i).includes(exit))
            problems.push(`${s.pinId} is not needed`);
    }
    for (const done of waysToPlay(plan)) {
        const next = findRouteNext(plan.steps, stateOf(flagsWith(plan, done), skill));
        const at = next ? plan.steps.indexOf(next) : -1;
        if (done.length === all.length) {
            if (next) problems.push(`${next.pinId} is next with everything done`);
        } else if (at < 0) problems.push(`no next after ${done.join()}`);
        else if (done.includes(at)) problems.push(`${next?.pinId} is next though done`);
        else if (!plan.reaches(at, done)) problems.push(`${next?.pinId} can't be reached after ${done.join()}`);
    }
    return problems;
}

describe.skipIf(!WAD).each(['freedoom1', 'freedoom2'] as const)('DOOM-36: every level of %s', name => {
    it('names, at every point of every order it can be played in, a next thing not done and within reach', { timeout: 600_000 }, () => {
        const file = path.join(path.dirname(WAD ?? ''), `${name}.wad`);
        const levels = findMaps(readWad(fs.readFileSync(file), name));
        expect(levels.length).toBeGreaterThan(30);
        const problems: string[] = [];
        const none: string[] = [];
        for (const map of levels) {
            const level = readLevel(map);
            const id = `${name}.${map.name.toLowerCase()}`;
            const pins = pinsOf(level, id);
            const plans = ALL_SKILLS.map(skill => ({ skill, plan: planRoute(level, { mapId: id, pins, skill }) }));
            if (plans.every(p => p.plan === null)) none.push(map.name);
            else if (plans.some(p => p.plan === null)) problems.push(`${map.name}: no route on some skills`);
            for (const { skill, plan } of plans)
                if (plan) problems.push(...problemsOf(plan, pins, skill).map(p => `${map.name}, ${skill}: ${p}`));
        }
        expect([...new Set(problems)]).toEqual([]);
        expect(none).toEqual(NO_ROUTE[name]);
    });
});

/* the colours "Reach the exit (needs the blue and red keys) or the secret exit (...)" gives the exit */
const coloursIn = (row: string): string[] =>
    KEY_COLOURS.filter(c => new RegExp(`\\b${c}\\b`).test(/^Reach the exit \(([^)]*)\)/.exec(row)?.[1] ?? ''));

/* rows the route graph alone made too short: a switch it takes as used is behind a key's door */
const WAS_SHORT = {
    freedoom1: { E1M6: 'blue and yellow', E2M2: 'blue and red', E2M9: 'blue and red', E3M9: 'red', E4M2: 'yellow and red', E4M6: 'blue and yellow', E4M9: 'blue and red' },
    freedoom2: { MAP10: 'blue, yellow and red', MAP15: 'yellow and red', MAP24: 'blue, yellow and red', MAP27: 'yellow and red' },
};

describe.skipIf(!WAD).each(['freedoom1', 'freedoom2'] as const)("DOOM-13: every exit's row in %s", name => {
    it('names every key its route takes, on every skill', { timeout: 600_000 }, () => {
        const file = path.join(path.dirname(WAD ?? ''), `${name}.wad`);
        const short: string[] = [];
        const rows: Record<string, string> = {};
        let routes = 0;
        for (const map of findMaps(readWad(fs.readFileSync(file), name))) {
            const level = readLevel(map);
            const pins = pinsOf(level, 'm');
            const row = exitRow(level) ?? '';
            rows[map.name] = row;
            for (const skill of ALL_SKILLS) {
                const plan = planRoute(level, { mapId: 'm', pins, skill });
                if (!plan) continue;
                routes++;
                const taken = plan.steps.filter(s => s.kind === 'key').map(s => JSON.stringify(s.done));
                const needed = KEY_COLOURS.filter(c => taken.some(t => t.includes(`key_done.${c}_`)));
                const missing = needed.filter(c => !coloursIn(row).includes(c));
                if (missing.length) short.push(`${map.name}, ${skill}: ${row} leaves out ${missing.join()}`);
            }
        }
        expect(routes).toBeGreaterThan(100);
        expect(short).toEqual([]);
        for (const [map, keys] of Object.entries(WAS_SHORT[name]))
            expect(rows[map], map).toMatch(new RegExp(`^Reach the exit \\(needs the ${keys} keys?\\)`));
    });
});
