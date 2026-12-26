/*
 * The level guide: what a map asks of the player, read from its own THINGS, LINEDEFS and SECTORS
 * and worded by the templates below (no written walkthrough). The keys in the order the map's
 * route graph lets the player take them, each with the doors it opens; the exit (and a secret
 * exit) with the keys it needs; each secret. They become the map's objectives, which Missions
 * shows as its place's card (DOOM-13), ticking from map-scoped flags the live source streams
 * (guide-flags.ts, DOOM-15).
 */
import type { GameState, MapLandmark, NavGraph, ObjectiveMeta } from '@gameslate/sdk';
import { evaluate, guardNotNull } from '@gameslate/sdk';
import { DOOM_KEY_IDS } from '../decode.js';
import {
    KEY_COLOURS,
    keyDoneFlag,
    levelFinishedFlag,
    secretFoundFlag,
    type KeyColourName,
} from '../guide-flags.js';
import { doorLocks } from './door-locks.js';
import { KEY_THINGS } from '../things.js';
import { getSectorAt, sideSector, type Level } from './level.js';
import { pickupSectors, switchSectors } from './reach.js';
import { ALL_SKILLS, spawnSkills } from './pins.js';
import { itemPinId } from '../pickup-text.js';
import { NO_ANCHOR } from './secrets.js';
import { isSecretSector, lineRole, lineTrigger, type KeyColour } from './specials.js';
import { KEY_NAMES, type GameNames } from '../names.js';

export type KeyId = (typeof DOOM_KEY_IDS)[number];

const PLAYER_1_START = 1;

export interface KeyPlace {
    id: KeyId;
    colour: KeyColourName;
    /** the sectors it can be picked up from (a map may place the same key more than once) */
    sectors: number[];
    /** its THINGS indices: each pin but one is named by it (isPinOfKey) */
    things: number[];
    /** the skills any of them spawns on (state.difficulty values) */
    skills: string[];
}

export interface ExitPlace {
    secret: boolean;
    /** where the player stands to use it: an exit switch's front (or beside a low alcove), either
     * side of a line walked over */
    sectors: number[];
    line: number;
}

export interface LevelFacts {
    /** the player's start sector; undefined on a map with no player 1 start */
    start: number | undefined;
    keys: KeyPlace[];
    exits: ExitPlace[];
    /** the secret sectors, in sector order (the pins' numbering) */
    secrets: number[];
}

/** Whether a map's pin stands for this key: the one its card shows, or another by its index. */
export const isPinOfKey = (pin: Pick<MapLandmark, 'id'>, key: KeyPlace): boolean =>
    pin.id === itemPinId(key.id) || key.things.some(t => pin.id === `thing_${t}`);

/** The keys a single-player game places, in the inventory's key order. */
function keyPlaces(level: Level): KeyPlace[] {
    const byId = new Map<KeyId, KeyPlace>();
    level.things.forEach((thing, index) => {
        const key = KEY_THINGS.get(thing.type);
        const id = DOOM_KEY_IDS.find(k => k === key?.id);
        const skills = spawnSkills(thing.flags);
        if (!key || !id || skills.length === 0) return;
        const place = byId.get(id) ?? {
            id,
            colour: key.colour,
            sectors: [],
            things: [],
            skills: [],
        };
        for (const sector of pickupSectors(level, thing)) {
            if (!place.sectors.includes(sector)) place.sectors.push(sector);
        }
        place.things.push(index);
        for (const s of skills) if (!place.skills.includes(s)) place.skills.push(s);
        byId.set(id, place);
    });
    return DOOM_KEY_IDS.flatMap(id => byId.get(id) ?? []);
}

function exitPlaces(level: Level): ExitPlace[] {
    return level.linedefs.flatMap((line, index) => {
        const role = lineRole(line.special);
        if (role.role !== 'exit') return [];
        /* a switch is pressed from its front; a line walked over (or Boom's shot exits, which
         * lineTrigger doesn't name) from either side */
        const front = sideSector(level, line, 0);
        const sectors =
            lineTrigger(line.special)?.activation === 'switch'
                ? front === undefined
                    ? []
                    : switchSectors(level, line, front)
                : [0, 1].flatMap(s => sideSector(level, line, s) ?? []);
        return [{ secret: role.secret, sectors, line: index }];
    });
}

/** What the guide is made of, from the map's own lumps. */
export function levelFacts(level: Level): LevelFacts {
    const startIndex = level.things.map(t => t.type).lastIndexOf(PLAYER_1_START);
    const start = level.things[startIndex];
    return {
        start: start ? getSectorAt(level, start.x, start.y) : undefined,
        keys: keyPlaces(level),
        exits: exitPlaces(level),
        secrets: level.sectors.flatMap((s, i) => (isSecretSector(s.special) ? [i] : [])),
    };
}

/* a state holding exactly these keys, for evaluating a link's `requires` as wayfind does */
const holding = (keys: readonly KeyId[]): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: '',
    position: null,
    objectives: {},
    flags: {},
    inventory: [...keys],
});

/** Each sector the player can reach from `start` holding `keys`, by how many crossings away. */
export function reachable(
    graph: NavGraph,
    start: number,
    keys: readonly KeyId[],
): Map<number, number> {
    const state = holding(keys);
    const next = new Map<number, number[]>();
    for (const l of graph.links) {
        if (l.toLayer || (l.requires && evaluate(l.requires, state) !== 'met')) continue;
        next.set(l.from, [...(next.get(l.from) ?? []), l.to]);
    }
    const out = new Map([[start, 0]]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
        const from = queue[i] ?? start;
        const hops = (out.get(from) ?? 0) + 1;
        for (const to of next.get(from) ?? []) {
            if (out.has(to)) continue;
            out.set(to, hops);
            queue.push(to);
        }
    }
    return out;
}

const nearest = (sectors: readonly number[], reach: Map<number, number>): number | undefined => {
    let best: number | undefined;
    for (const s of sectors) {
        const hops = reach.get(s);
        if (hops !== undefined && (best === undefined || hops < best)) best = hops;
    }
    return best;
};

/**
 * The order the player can take `wanted` in, each round taking every one now in reach, the nearest
 * first: all of them, or only as many as the map lets them reach (`complete` false).
 */
function takeInOrder(
    graph: NavGraph,
    start: number,
    wanted: readonly KeyPlace[],
): { order: KeyPlace[]; complete: boolean } {
    const order: KeyPlace[] = [];
    for (;;) {
        const reach = reachable(
            graph,
            start,
            order.map(k => k.id),
        );
        const round = wanted
            .filter(k => !order.includes(k))
            .flatMap(k => {
                const hops = nearest(k.sectors, reach);
                return hops === undefined ? [] : [{ k, hops }];
            })
            .sort((a, b) => a.hops - b.hops);
        if (round.length === 0) return { order, complete: order.length === wanted.length };
        for (const r of round) order.push(r.k);
    }
}

/** What an exit needs: these key colours (none at all, maybe), or unknown when no set of the
 * map's keys reaches it on the route graph. */
export type ExitNeeds = { kind: 'keys'; colours: KeyColourName[] } | { kind: 'unknown' };

export function subsetsBySize<T>(items: readonly T[]): T[][] {
    const all: T[][] = [[]];
    for (const item of items) for (const s of [...all]) all.push([...s, item]);
    return all.sort((a, b) => a.length - b.length);
}

/* the fewest keys that, taken in an order the map allows, open the way to one of `sectors` */
function fewestKeysTo(
    graph: NavGraph,
    facts: LevelFacts & { start: number },
    sectors: readonly number[],
): { order: KeyPlace[] } | undefined {
    for (const subset of subsetsBySize(facts.keys)) {
        const taken = takeInOrder(graph, facts.start, subset);
        if (!taken.complete) continue;
        const reach = reachable(
            graph,
            facts.start,
            taken.order.map(k => k.id),
        );
        if (sectors.some(s => reach.has(s))) return taken;
    }
    return undefined;
}

const coloursOf = (keys: readonly KeyPlace[]): KeyColourName[] =>
    KEY_COLOURS.filter(c => keys.some(k => k.colour === c));

export interface LevelRoute {
    /** the keys in the order to take them: those the exit needs first, then the rest */
    keys: KeyPlace[];
    exit: ExitNeeds | undefined;
    secretExit: ExitNeeds | undefined;
}

/** The keys the walk to each exit needs, in order (route.ts): absent when it can't tell. */
export interface ExitKeys {
    exit?: KeyId[] | undefined;
    secretExit?: KeyId[] | undefined;
}

/**
 * The keys' order and each exit's needs: by the walk (`walked`) where it gets there, else on the
 * map's route graph, which takes every switch as used and so can name too few.
 */
export function routeLevel(graph: NavGraph, facts: LevelFacts, walked: ExitKeys = {}): LevelRoute {
    const exitSectors = (secret: boolean) =>
        facts.exits.filter(e => e.secret === secret).flatMap(e => e.sectors);
    const { start } = facts;
    if (start === undefined) {
        const unknown = (secret: boolean): ExitNeeds | undefined =>
            exitSectors(secret).length ? { kind: 'unknown' } : undefined;
        return { keys: facts.keys, exit: unknown(false), secretExit: unknown(true) };
    }
    const withStart = { ...facts, start };
    const needs = (secret: boolean) => {
        const sectors = exitSectors(secret);
        if (sectors.length === 0) return { needs: undefined, order: [] };
        const ids = secret ? walked.secretExit : walked.exit;
        const way = ids
            ? { order: ids.flatMap(id => facts.keys.filter(k => k.id === id)) }
            : fewestKeysTo(graph, withStart, sectors);
        return way
            ? { needs: { kind: 'keys' as const, colours: coloursOf(way.order) }, order: way.order }
            : { needs: { kind: 'unknown' as const }, order: [] };
    };
    const exit = needs(false);
    const secretExit = needs(true);
    const rest = takeInOrder(graph, start, facts.keys).order;
    const keys = [...exit.order, ...rest, ...facts.keys].filter(
        (k, i, all) => all.indexOf(k) === i,
    );
    return { keys, exit: exit.needs, secretExit: secretExit.needs };
}

/* ---- the templates ---- */

/* the key as the game being played names it, as the Inventory does (names.ts, DOOM-18) */
const keyLabel = (id: KeyId, names: GameNames): string => KEY_NAMES[id][names];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function andList(words: readonly string[]): string {
    if (words.length <= 1) return words.join('');
    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** "needs the blue and red keys", "no key needed", or nothing when the graph can't tell. */
export function needsText(needs: ExitNeeds): string | undefined {
    if (needs.kind === 'unknown') return undefined;
    if (needs.colours.length === 0) return 'no key needed';
    const keys = needs.colours.length === 1 ? 'key' : 'keys';
    return `needs the ${andList(needs.colours)} ${keys}`;
}

const withNeeds = (what: string, needs: ExitNeeds): string => {
    const text = needsText(needs);
    return text ? `${what} (${text})` : what;
};

/** "Reach the exit (needs the blue key) or the secret exit (no key needed)". */
export function exitLabel(route: Pick<LevelRoute, 'exit' | 'secretExit'>): string | undefined {
    const { exit, secretExit } = route;
    if (exit && secretExit)
        return `Reach ${withNeeds('the exit', exit)} or ${withNeeds('the secret exit', secretExit)}`;
    if (exit) return `Reach ${withNeeds('the exit', exit)}`;
    if (secretExit) return `Reach ${withNeeds('the secret exit', secretExit)}`;
    return undefined;
}

export function keyObjectiveLabel(id: KeyId, doors: number, names: GameNames): string {
    const get = `Get the ${keyLabel(id, names)}`;
    return doors > 0 ? `${get} (opens ${plural(doors, 'door')})` : get;
}

/* its number among the level's, as its pin's description gives it */
const secretLabel = (ordinal: number, total: number): string => `Find secret ${ordinal} of ${total}`;

/** Where a secret is, for the line under its row: its pin's first sentence (describeSecret), or
 * none when the map has nothing to place it by. */
export function secretDetail(context: string): string | undefined {
    if (context.startsWith(NO_ANCHOR)) return undefined;
    const where = SECRET_WHERE.exec(context)?.[1];
    /* describeSecret's wording changed under this reader: say so rather than drop the where */
    guardNotNull(where, () => `a secret's description doesn't say where it is: ${context}`);
    return where;
}

/* "About 9 m north of the Shotgun." or "Right by the Shotgun." */
const SECRET_WHERE = /^((?:About|Right by) [^.]+)\./;

/* ---- the objectives and their pins ---- */

function addLink(pin: MapLandmark, label: string, to: string): void {
    pin.links ??= [];
    if (!pin.links.some(l => l.to === to && l.label === label)) pin.links.push({ label, to });
}

/* the doors a key's colour opens: each door pin whose sector that colour (or any key) unlocks,
 * by the rule the route graph and the pins' tint use (door-locks.ts) */
const doorsOf = (
    pins: readonly MapLandmark[],
    locks: ReadonlyMap<number, readonly KeyColour[]>,
    colour: KeyColourName,
) =>
    pins.filter(p => {
        const sector = /^door_(\d+)$/.exec(p.id)?.[1];
        const colours = sector === undefined ? undefined : locks.get(Number(sector));
        return colours?.includes(colour) || colours?.includes('any');
    });

function keyObjectives(
    level: Level,
    keys: readonly KeyPlace[],
    { mapId, pins, names }: Pick<GuideInputs, 'mapId' | 'pins' | 'names'>,
): ObjectiveMeta[] {
    const locks = doorLocks(level);
    return keys.map(key => {
        const id = `${mapId}.key.${key.id}`;
        const doors = doorsOf(pins, locks, key.colour);
        /* a key placed on some skills only is a row on those only (DOOM-13); its pin names no
         * objective, since the core would hide it wherever the skill isn't read (a demo) */
        const gated = key.skills.length < ALL_SKILLS.length;
        for (const pin of pins.filter(p => isPinOfKey(p, key))) {
            if (!gated) pin.requiresObjective = id;
            for (const door of doors) {
                addLink(pin, 'Opens', door.id);
                addLink(door, 'Opened with', pin.id);
            }
        }
        return {
            id,
            label: keyObjectiveLabel(key.id, doors.length, names),
            ...(gated ? { difficulties: ALL_SKILLS.filter(d => key.skills.includes(d)) } : {}),
            completedByFlags: [keyDoneFlag(mapId, key.id)],
        };
    });
}

function exitObjective(mapId: string, route: LevelRoute, pins: readonly MapLandmark[]) {
    const label = exitLabel(route);
    if (!label) return [];
    const id = `${mapId}.exit`;
    for (const pin of pins) if (pin.kind === 'exit') pin.requiresObjective = id;
    return [{ id, label, completedByFlags: [levelFinishedFlag(mapId)] }];
}

function secretObjectives(
    mapId: string,
    secrets: readonly number[],
    pins: readonly MapLandmark[],
): ObjectiveMeta[] {
    return secrets.map((sector, i) => {
        const pin = pins.find(p => p.id === `secret_${sector}`);
        guardNotNull(pin?.context, () => `${mapId}: secret ${sector} has no pin`);
        const id = `${mapId}.secret.${sector}`;
        pin.requiresObjective = id;
        const detail = secretDetail(pin.context);
        return {
            id,
            /* the Map names the pin by this label, so the place, which may name an item the player
             * hasn't found, stays out of it (SPOILERS-07) */
            label: secretLabel(i + 1, secrets.length),
            ...(detail ? { detail } : {}),
            completedByFlags: [secretFoundFlag(mapId, sector)],
        };
    });
}

/** What the guide reads beside the level: the map's id, route graph and pins, and whose names
 * the game goes by. */
export interface GuideInputs {
    mapId: string;
    graph: NavGraph;
    pins: readonly MapLandmark[];
    names: GameNames;
    /** the keys each exit's walk needs (exitKeysOf) */
    exitKeys: ExitKeys;
}

/**
 * The map's objectives: its keys in order, its exit, its secrets. Marks the pins they point at
 * (in place): a key's, an exit's and a secret's pins name their objective, so Missions' "On Map"
 * finds them, and a key links to the doors it opens.
 */
export function levelGuide(level: Level, inputs: GuideInputs): ObjectiveMeta[] {
    const { mapId, graph, pins } = inputs;
    const facts = levelFacts(level);
    const route = routeLevel(graph, facts, inputs.exitKeys);
    return [
        ...keyObjectives(level, route.keys, inputs),
        ...exitObjective(mapId, route, pins),
        ...secretObjectives(mapId, facts.secrets, pins),
    ];
}
