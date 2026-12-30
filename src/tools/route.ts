/*
 * The way to a level's exit, one thing at a time (DOOM-36): the keys to take, the locked doors to
 * open and the switches to press that nothing else gets the player past, in an order the map
 * allows, then the exit. Unlike the route graph (nav.ts), which takes every switch and line as
 * already used, a way opens here only once something that opens it has been set off. Doors opened
 * by hand without a key, lines walked over and lifts are part of the walk, so they are no step.
 *
 * The exit's row in Missions names the keys this way needs (exitKeysOf, DOOM-13). Nothing shows the
 * steps yet: the core has no field for a level's own Next, so no asset carries them.
 */
import { append, evaluate, type Condition, type GameState, type MapLandmark } from '@mabelguide/sdk';
import { doorOpenedFlag, keyDoneFlag, levelFinishedFlag, switchUsedFlag, type KeyColourName } from '../guide-flags.js';
import { distance } from './distance.js';
import {
    isPinOfKey,
    levelFacts,
    subsetsBySize,
    type ExitKeys,
    type KeyId,
    type KeyPlace,
} from './guide.js';
import { getSector, sideSector, type Level, type Linedef } from './level.js';
import { levelToNavGraph, step } from './nav.js';
import { ALL_SKILLS } from './pins.js';
import { pressSectors } from './reach.js';
import {
    PLAYER_HEIGHT,
    doorOpener,
    isOneTimeSwitch,
    isSecretSector,
    lineRole,
    lineTrigger,
    type KeyColour,
} from './specials.js';

export interface RouteStep {
    kind: 'key' | 'door' | 'switch' | 'exit';
    /** the pin that marks it */
    pinId: string;
    /** holds once it's done, from the live flags; none when the game keeps no record of it */
    done?: Condition;
}

/** A line that moves sectors, or a face that opens its own door. */
interface Opener {
    line: number;
    /** where the player stands to set it off */
    from: number[];
    key: KeyColour | undefined;
    moves: number[];
    /** walked over, a lift's, or a door without a lock: it happens on the way */
    onTheWay: boolean;
}

/** Something the player goes out of their way to do. */
interface Task extends RouteStep {
    /** any one of these sectors */
    at: number[];
    needs: KeyColour | undefined;
    gives: { key: KeyColourName } | { moves: number[] } | null;
}

interface Way {
    from: number;
    to: number;
    /** the moving sectors that must have moved: each of these */
    all: number[];
    /** or any one of these */
    any: number[];
}

const keyOf = (special: number): KeyColour | undefined => {
    const role = lineRole(special);
    return role.role === 'keyDoor' ? role.key : undefined;
};

const isShut = (level: Level, sector: number): boolean => {
    const { floor, ceiling } = getSector(level, sector);
    return ceiling - floor < PLAYER_HEIGHT;
};

function standsAt(level: Level, line: Linedef, activation: string): number[] {
    const front = sideSector(level, line, 0);
    const back = sideSector(level, line, 1);
    if (activation === 'walk') return [front, back].flatMap(s => s ?? []);
    if (front === undefined) return [];
    return activation === 'switch' ? pressSectors(level, line, front) : [front];
}

function openersOf(level: Level): Opener[] {
    return level.linedefs.flatMap((line, index): Opener[] => {
        const t = lineTrigger(line.special);
        if (!t || t.action === 'teleport' || t.action === 'exit') return [];
        const key = keyOf(line.special);
        const back = sideSector(level, line, 1);
        const moves =
            t.activation === 'door'
                ? back === undefined
                    ? []
                    : [back]
                : level.sectors.flatMap((s, i) => (line.tag !== 0 && s.tag === line.tag ? [i] : []));
        if (t.action === 'door' && doorOpener(line.special, back !== undefined) === 'none') return [];
        const byHand = t.activation === 'door' || t.activation === 'walk' || t.action === 'lift';
        return moves.length
            ? [{ line: index, from: standsAt(level, line, t.activation), key, moves, onTheWay: byHand && !key }]
            : [];
    });
}

/* each way through the level, and what must have moved for it to be open */
function waysOf(level: Level, openers: readonly Opener[]): Way[] {
    const moving = new Set(openers.flatMap(o => o.moves));
    return levelToNavGraph(level).links.flatMap(({ from, to, kind }) => {
        if (kind !== 'door' && kind !== 'lift') return { from, to, all: [], any: [] };
        const a = getSector(level, from);
        const b = getSector(level, to);
        if (step(a, b, { from: a.floor, to: b.floor })) return { from, to, all: [], any: [] };
        const movers = [from, to].filter(s => moving.has(s));
        /* shut, and nothing a player does opens it */
        if (movers.length === 0) return [];
        const shut = [from, to].filter(s => isShut(level, s));
        return shut.length ? { from, to, all: shut, any: [] } : { from, to, all: [], any: movers };
    });
}

interface World {
    start: number;
    /** by the sector the player stands in to set each off */
    openers: ReadonlyMap<number, readonly Opener[]>;
    ways: ReadonlyMap<number, readonly Way[]>;
}

const unlocks = (needs: KeyColour | undefined, keys: ReadonlySet<KeyColourName>): boolean =>
    needs === undefined || (needs === 'any' ? keys.size > 0 : keys.has(needs));

/** Lists each value under every key it names. */
function under<T>(all: readonly T[], keysOf: (t: T) => readonly number[]): Map<number, T[]> {
    const out = new Map<number, T[]>();
    for (const t of all)
        for (const k of new Set(keysOf(t))) {
            const list = out.get(k);
            if (list) list.push(t);
            else out.set(k, [t]);
        }
    return out;
}

/** A player walking the level: everywhere they get to, whatever is on the way set off as they go. */
class Walk {
    readonly keys = new Set<KeyColourName>();
    /** how many sectors they had been to when they came to each: the nearer, the fewer */
    private readonly reached = new Map<number, number>();
    private readonly moved = new Set<number>();
    /** ways met shut, by each sector whose moving may open them */
    private readonly waiting = new Map<number, Way[]>();

    constructor(private readonly world: World) {
        this.walkFrom([world.start]);
    }

    /** When they first came to one of these sectors; Infinity when they can't. */
    cameTo(at: readonly number[]): number {
        return at.reduce((first, s) => Math.min(first, this.reached.get(s) ?? Infinity), Infinity);
    }

    canDo(task: Task): boolean {
        return unlocks(task.needs, this.keys) && this.cameTo(task.at) < Infinity;
    }

    do(task: Task): void {
        if (!task.gives) return;
        if ('key' in task.gives) this.keys.add(task.gives.key);
        else this.walkFrom(this.moveAll(task.gives.moves));
    }

    private isOpen(way: Way): boolean {
        return (
            way.all.every(s => this.moved.has(s)) &&
            (way.any.length === 0 || way.any.some(s => this.moved.has(s)))
        );
    }

    /* the sectors these let the player into now */
    private moveAll(sectors: readonly number[]): number[] {
        const fresh = sectors.filter(s => !this.moved.has(s));
        for (const s of fresh) this.moved.add(s);
        return fresh.flatMap(s =>
            (this.waiting.get(s) ?? []).filter(w => this.isOpen(w)).map(w => w.to),
        );
    }

    private walkFrom(first: readonly number[]): void {
        const queue = [...first];
        for (const at of queue) {
            if (this.reached.has(at)) continue;
            this.reached.set(at, this.reached.size);
            for (const way of this.world.ways.get(at) ?? []) {
                if (this.isOpen(way)) queue.push(way.to);
                else
                    for (const s of [...way.all, ...way.any])
                        this.waiting.set(s, [...(this.waiting.get(s) ?? []), way]);
            }
            for (const o of this.world.openers.get(at) ?? [])
                if (o.onTheWay) append(queue, this.moveAll(o.moves));
        }
    }
}

/** These tasks in the order the map lets the player do them, the nearest first, until `goal` can
 * be; null when it never can. */
function inOrder(world: World, tasks: readonly Task[], goal: Task): Task[] | null {
    const walk = new Walk(world);
    const order: Task[] = [];
    while (!walk.canDo(goal)) {
        const [next] = tasks
            .filter(t => !order.includes(t) && walk.canDo(t))
            .sort((a, b) => walk.cameTo(a.at) - walk.cameTo(b.at));
        if (!next) return null;
        walk.do(next);
        order.push(next);
    }
    return order;
}

/* the fewest of them that still get there: each is let go of in turn, those in a secret first, then
 * the last done, and kept only when the exit can't be reached without it */
function neededOf(level: Level, world: World, tasks: readonly Task[], goal: Task): Task[] | null {
    const found = inOrder(world, tasks, goal);
    if (!found) return null;
    const inSecret = (t: Task) => t.at.every(s => isSecretSector(getSector(level, s).special));
    const last = [...found].reverse();
    let kept = found;
    for (const t of [...last.filter(inSecret), ...last.filter(t => !inSecret(t))]) {
        const without = kept.filter(k => k !== t);
        if (inOrder(world, without, goal)) kept = without;
    }
    return inOrder(world, kept, goal);
}

/* ---- the level's tasks ---- */

function keyTasks(mapId: string, keys: readonly KeyPlace[], pins: readonly MapLandmark[]): Task[] {
    return keys.flatMap(key => {
        const pin = pins.find(p => isPinOfKey(p, key));
        if (!pin) return [];
        /* either form of a colour opens its doors, so holding one is having done this */
        const flags = keys
            .filter(k => k.colour === key.colour)
            .map(k => ({ flag: keyDoneFlag(mapId, k.id) }));
        const [only] = flags;
        return [
            {
                kind: 'key' as const,
                pinId: pin.id,
                done: flags.length === 1 && only ? only : { any: flags },
                at: key.sectors,
                needs: undefined,
                gives: { key: key.colour },
            },
        ];
    });
}

function openerTasks(
    level: Level,
    mapId: string,
    openers: readonly Opener[],
    pinned: ReadonlySet<string>,
): Task[] {
    return openers.flatMap((o): Task[] => {
        const line = level.linedefs[o.line];
        const activation = line && lineTrigger(line.special)?.activation;
        if (!line || !activation || o.onTheWay) return [];
        const door = o.moves.find(s => pinned.has(`door_${s}`) && isShut(level, s));
        const opened = door === undefined ? undefined : { flag: doorOpenedFlag(mapId, door) };
        const base = { at: o.from, needs: o.key, gives: { moves: o.moves } };
        if (activation === 'door' || activation === 'walk')
            return door === undefined || !opened
                ? []
                : [{ ...base, kind: 'door', pinId: `door_${door}`, done: opened }];
        const used = isOneTimeSwitch(line.special) ? { flag: switchUsedFlag(mapId, o.line) } : opened;
        const pinId = `switch_${o.line}`;
        return pinned.has(pinId) ? [{ ...base, kind: 'switch', pinId, ...(used ? { done: used } : {}) }] : [];
    });
}

/* an exit built of several lines has one pin: the nearest to its line */
function exitTasks(level: Level, mapId: string, pins: readonly MapLandmark[]): Task[] {
    return levelFacts(level).exits.flatMap((e): Task[] => {
        const line = level.linedefs[e.line];
        const a = line && level.vertices[line.v1];
        const b = line && level.vertices[line.v2];
        if (e.secret || !a || !b) return [];
        const far = (p: MapLandmark) =>
            distance(p.world[0] - (a.x + b.x) / 2, p.world[2] - (a.y + b.y) / 2);
        const [pin] = pins
            .filter(p => p.kind === 'exit' && p.label === 'Exit')
            .sort((p, q) => far(p) - far(q));
        return pin
            ? [{ kind: 'exit', pinId: pin.id, done: { flag: levelFinishedFlag(mapId) }, at: e.sectors, needs: undefined, gives: null }]
            : [];
    });
}

const worldOf = (level: Level, start: number, openers: readonly Opener[]): World => ({
    start,
    openers: under(openers, o => o.from),
    ways: under(waysOf(level, openers), w => [w.from]),
});

/** A level's route, and what the test asks of it. */
export interface LevelRoutePlan {
    steps: RouteStep[];
    /** whether the player gets to step `i` having done these others (by index), in whatever order */
    reaches: (i: number, done: readonly number[]) => boolean;
}

/**
 * The steps to the level's exit on this skill (a `state.difficulty` value), the exit last; null when
 * the level has no start or exit, or the map's lines don't say how it is reached.
 */
export function planRoute(
    level: Level,
    { mapId, pins, skill }: { mapId: string; pins: readonly MapLandmark[]; skill: string },
): LevelRoutePlan | null {
    const { start, keys } = levelFacts(level);
    if (start === undefined) return null;
    const openers = openersOf(level);
    const world = worldOf(level, start, openers);
    const pinned = new Set(pins.map(p => p.id));
    const tasks = [
        ...keyTasks(mapId, keys.filter(k => k.skills.includes(skill)), pins),
        ...openerTasks(level, mapId, openers, pinned),
    ];
    const plans = exitTasks(level, mapId, pins).flatMap(goal => {
        const needed = neededOf(level, world, tasks, goal);
        return needed ? [[...needed, goal]] : [];
    });
    const [plan] = plans.sort((a, b) => a.length - b.length);
    if (!plan) return null;
    return {
        steps: plan.map(({ kind, pinId, done }) => ({ kind, pinId, ...(done ? { done } : {}) })),
        reaches: (i, done) => {
            const walk = new Walk(world);
            for (const d of done) {
                const task = plan[d];
                if (task) walk.do(task);
            }
            const task = plan[i];
            return task !== undefined && walk.canDo(task);
        },
    };
}

/**
 * The keys the player must take to walk to the level's exit and to its secret one, one a colour, in
 * an order the map allows: the fewest that do on any one skill, and every skill's together, so a
 * row that names them never names too few. None for an exit the map's lines don't say how to reach.
 */
export function exitKeysOf(
    level: Level,
    { mapId, pins }: { mapId: string; pins: readonly MapLandmark[] },
): ExitKeys {
    const { start, keys, exits } = levelFacts(level);
    if (start === undefined || exits.length === 0) return {};
    const openers = openersOf(level);
    const world = worldOf(level, start, openers);
    const opened = openerTasks(level, mapId, openers, new Set(pins.map(p => p.id)));
    const placed = [...new Set(ALL_SKILLS.map(s => idsOn(keys, s).join()))].map(ids =>
        keys.filter(k => ids.split(',').includes(k.id)),
    );
    const keysTo = (secret: boolean): KeyId[] | undefined => {
        const at = exits.filter(e => e.secret === secret).flatMap(e => e.sectors);
        const goal: Task = { kind: 'exit', pinId: '', at, needs: undefined, gives: null };
        const found = placed.map(on => fewestKeys(world, { keys: on, opened, goal }));
        const known = found.flatMap(f => (f ? [f] : []));
        return known.length ? [...new Set(known.flat())] : undefined;
    };
    return { exit: keysTo(false), secretExit: keysTo(true) };
}

const idsOn = (keys: readonly KeyPlace[], skill: string): KeyId[] =>
    keys.filter(k => k.skills.includes(skill)).map(k => k.id);

/* with every switch and door in reach used, the fewest colours that get to `goal` */
function fewestKeys(
    world: World,
    { keys, opened, goal }: { keys: readonly KeyPlace[]; opened: readonly Task[]; goal: Task },
): KeyId[] | undefined {
    for (const colours of subsetsBySize([...new Set(keys.map(k => k.colour))])) {
        const taking = keys
            .filter(k => colours.includes(k.colour))
            .map(k => ({ id: k.id, colour: k.colour, task: keyTask(k) }));
        const order = inOrder(world, [...taking.map(t => t.task), ...opened], goal);
        if (!order) continue;
        const taken = taking
            .filter(t => order.includes(t.task))
            .sort((a, b) => order.indexOf(a.task) - order.indexOf(b.task));
        return taken.filter((t, i) => taken.findIndex(o => o.colour === t.colour) === i).map(t => t.id);
    }
    return undefined;
}

const keyTask = (key: KeyPlace): Task => ({
    kind: 'key',
    pinId: '',
    at: key.sectors,
    needs: undefined,
    gives: { key: key.colour },
});

/**
 * The next thing to do: the first step not done, whatever order the others were done in (each step
 * needs only those before it). None once all are done, and none when the game doesn't say whether
 * that step is (an engine that gives no switches): better no Next than a wrong one.
 */
export function findRouteNext(steps: readonly RouteStep[], state: GameState): RouteStep | null {
    for (const s of steps) {
        const done = s.done ? evaluate(s.done, state) : 'unknown';
        if (done !== 'met') return done === 'unmet' ? s : null;
    }
    return null;
}
