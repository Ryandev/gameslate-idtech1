/*
 * A Doom map → the navigation graph the web routes over (sdk NavGraph): one area per sector, and a
 * one-way link through each two-sided line the player can cross that way, by Doom's movement
 * rules: a step up of at most 24, at least 56 of headroom, no impassable lines. Drops are one-way;
 * doors and lifts count as passable (keyed doors need a key of that colour, in either game's names, as do
 * doors only a locked switch opens, and a way only a one-time switch opens needs it used);
 * walk-over teleporters link to their destination; damaging floors cost more to cross.
 */
import type { Condition, NavGraph, NavLink } from '@gameslate/sdk';
import { NO_SIDE, getSector, getSectorAt, type Level, type Linedef, type Sector } from './level.js';
import { edgesToLoops, sectorEdges } from './sectors.js';
import { doorLocks } from './door-locks.js';
import type { LinkNeed, SwitchNeeds } from './switch-needs.js';
import { lineTrigger, type KeyColour } from './specials.js';
import { keyIdsOfColour } from '../names.js';
import { KEY_COLOURS } from '../guide-flags.js';

/* doomwiki.org/wiki/Player: the highest step, and the room the player needs to stand. */
const MAX_STEP = 24;
const PLAYER_HEIGHT = 56;
/* Linedef flag: blocks players and monsters. */
const ML_BLOCKING = 0x1;
const TELEPORT_DESTINATION = 14;
/* Vanilla damaging sector specials, and Boom's generalized damage bits. */
const DAMAGING = new Set([4, 5, 7, 11, 16]);
const BOOM_DAMAGE_MASK = 0x60;
const HAZARD_COST = 4;

/* a colour's keys in either game (names.ts): any one opens its doors */
const anyKeyOf = (colour: Exclude<KeyColour, 'any'>): Condition[] =>
    keyIdsOfColour(colour).map(id => ({ has: id }));
const KEY_NEEDS: Record<Exclude<KeyColour, 'any'>, { requires: Condition; label: string }> = {
    blue: { requires: { any: anyKeyOf('blue') }, label: 'the blue key' },
    yellow: { requires: { any: anyKeyOf('yellow') }, label: 'the yellow key' },
    red: { requires: { any: anyKeyOf('red') }, label: 'the red key' },
};
const ANY_KEY = {
    requires: { any: KEY_COLOURS.flatMap(anyKeyOf) },
    label: 'a key',
};

const isDamaging = (special: number) =>
    DAMAGING.has(special & 0x1f) || (special > 0x1f && (special & BOOM_DAMAGE_MASK) !== 0);

function sectorSides(level: Level, line: Linedef): [number | undefined, number | undefined] {
    const side = (s: number) => (s === NO_SIDE ? undefined : level.sideSectors[s]);
    return [side(line.right), side(line.left)];
}

/** Sectors that move out of the way: doors (opened by hand or remotely), moving floors/ceilings,
 * and lifts, each with the lowest floor it goes down to. */
function movingSectors(level: Level): { doors: Set<number>; lifts: Map<number, number> } {
    const doors = new Set<number>();
    const liftSectors = new Set<number>();
    const tagged = (tag: number, into: Set<number>) =>
        level.sectors.forEach((s, i) => tag !== 0 && s.tag === tag && into.add(i));
    for (const line of level.linedefs) {
        const t = lineTrigger(line.special);
        if (!t) continue;
        if (t.activation === 'door') {
            const [, back] = sectorSides(level, line);
            if (back !== undefined) doors.add(back);
        } else if (t.action === 'lift') tagged(line.tag, liftSectors);
        /* doors, floors, ceilings and stairs moved by a switch, line or shot elsewhere: the
         * secret's or room's description says what to trigger; the route assumes it's done */
        else if (t.action !== 'teleport' && t.action !== 'exit') tagged(line.tag, doors);
    }
    return { doors, lifts: liftBottoms(level, liftSectors) };
}

/*
 * A lift goes down to the lowest floor beside it, or stays at its own when that is lower
 * (EV_DoPlat's P_FindLowestFloorSurrounding, p_plats.c), and back up to where it rests. So the
 * player can step on or off it at any height between: a lift resting closed against its ceiling,
 * or one whose way off is only open at the bottom, is still a way through. DOOM-19.
 */
function liftBottoms(level: Level, lifts: ReadonlySet<number>): Map<number, number> {
    const bottoms = new Map<number, number>();
    for (const lift of lifts) bottoms.set(lift, getSector(level, lift).floor);
    for (const line of level.linedefs) {
        const [front, back] = sectorSides(level, line);
        if (front === undefined || back === undefined) continue;
        for (const [lift, beside] of [
            [front, back],
            [back, front],
        ] as const) {
            const bottom = bottoms.get(lift);
            const floor = getSector(level, beside).floor;
            if (bottom !== undefined && floor < bottom) bottoms.set(lift, floor);
        }
    }
    return bottoms;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

interface Moving {
    /** what a way shut at rest needs a one-time switch for (switch-needs.ts) */
    switches: SwitchNeeds;
    doors: Set<number>;
    /** each lift sector and the lowest floor it goes down to */
    lifts: Map<number, number>;
    /** locked door sectors and the key colours that open them (door-locks.ts) */
    locked: Map<number, KeyColour[]>;
}

/* what a locked door sector needs: its one key, or any of several */
function needsFor(colours: readonly KeyColour[]): LinkNeed {
    if (colours.includes('any')) return ANY_KEY;
    const needs = colours.flatMap(c => (c === 'any' ? [] : [KEY_NEEDS[c]]));
    const [only] = needs;
    if (only && needs.length === 1) return only;
    return {
        requires: { any: needs.map(n => n.requires) },
        label: needs.map(n => n.label).join(' or '),
    };
}

/** Whether (and how) the player can cross `line` from sector `from` into `to`. */
function crossing(
    level: Level,
    line: Linedef,
    { from, to }: { from: number; to: number },
    moving: Moving,
): NavLink['kind'] | null {
    const a = getSector(level, from);
    const b = getSector(level, to);
    if (line.flags & ML_BLOCKING) return null;
    if (moving.doors.has(to) || moving.doors.has(from)) return 'door';
    const plain = step(a, b, { from: a.floor, to: b.floor });
    if (plain) return plain;
    /* a lift's floor stops wherever suits the crossing, between its bottom and its rest: level
     * with the other side's floor if it can */
    const floorFor = (sector: number, rest: number, other: number) => {
        const bottom = moving.lifts.get(sector);
        return bottom === undefined ? rest : clamp(other, bottom, rest);
    };
    const fromFloor = floorFor(from, a.floor, b.floor);
    const toFloor = floorFor(to, b.floor, fromFloor);
    if (fromFloor === a.floor && toFloor === b.floor) return null;
    return step(a, b, { from: fromFloor, to: toFloor }) ? 'lift' : null;
}

/* a walk or a drop between floors at these heights, under the two sectors' ceilings, or neither */
function step(
    a: Sector,
    b: Sector,
    floors: { from: number; to: number },
): 'walk' | 'drop' | null {
    const rise = floors.to - floors.from;
    const headroom = Math.min(a.ceiling, b.ceiling) - Math.max(floors.from, floors.to);
    if (rise > MAX_STEP || headroom < PLAYER_HEIGHT) return null;
    return rise < -MAX_STEP ? 'drop' : 'walk';
}

function openAtRest(level: Level, from: number, to: number): boolean {
    const a = getSector(level, from);
    const b = getSector(level, to);
    return step(a, b, { from: a.floor, to: b.floor }) !== null;
}

/* What a way through a sector that moves needs: the key of a door only locked openers open
 * (door-locks.ts), or, shut at rest, the one-time switch that opens it. */
function doorNeed(
    level: Level,
    { from, to }: { from: number; to: number },
    moving: Moving,
): LinkNeed | undefined {
    const lock = moving.locked.get(to) ?? moving.locked.get(from);
    if (lock) return needsFor(lock);
    return openAtRest(level, from, to) ? undefined : moving.switches(from, to);
}

function lineEnds(level: Level, line: Linedef): [[number, number], [number, number]] | null {
    const v1 = level.vertices[line.v1];
    const v2 = level.vertices[line.v2];
    return v1 && v2
        ? [
              [v1.x, v1.y],
              [v2.x, v2.y],
          ]
        : null;
}

function walkLinks(level: Level, moving: Moving): NavLink[] {
    const links: NavLink[] = [];
    for (const line of level.linedefs) {
        const [front, back] = sectorSides(level, line);
        const ends = lineEnds(level, line);
        if (front === undefined || back === undefined || front === back || !ends) continue;
        for (const [from, to] of [
            [front, back],
            [back, front],
        ] as const) {
            const kind = crossing(level, line, { from, to }, moving);
            if (!kind) continue;
            const need = kind === 'door' ? doorNeed(level, { from, to }, moving) : undefined;
            links.push({
                from,
                to,
                a: ends[0],
                b: ends[1],
                kind,
                ...(need ? { requires: need.requires, requiresLabel: need.label } : {}),
            });
        }
    }
    return links;
}

/* Walk-over teleporters work from their front side and land on the destination thing in the
 * sector tagged like the line. */
function teleportLinks(level: Level): NavLink[] {
    const links: NavLink[] = [];
    for (const line of level.linedefs) {
        if (lineTrigger(line.special)?.action !== 'teleport' || line.tag === 0) continue;
        const [front] = sectorSides(level, line);
        const ends = lineEnds(level, line);
        const dest = level.things.find(
            t =>
                t.type === TELEPORT_DESTINATION &&
                getSector(level, getSectorAt(level, t.x, t.y)).tag === line.tag,
        );
        if (front === undefined || !ends || !dest) continue;
        links.push({
            from: front,
            to: getSectorAt(level, dest.x, dest.y),
            a: ends[0],
            b: ends[1],
            kind: 'teleport',
            dest: [dest.x, dest.y],
        });
    }
    return links;
}

/**
 * `switches` adds what a way waits for (DOOM-26), for the Map's routes; the level guide's graph
 * goes without: its keys and exits are worked out with every switch used.
 */
export function levelToNavGraph(level: Level, switches: SwitchNeeds = () => undefined): NavGraph {
    const edges = sectorEdges(level);
    const areas = level.sectors.map((sector, i) => ({
        floor: sector.floor,
        loops: edgesToLoops(edges[i] ?? []).map(loop => loop.flatMap(v => [v.x, v.y])),
        ...(isDamaging(sector.special) ? { costFactor: HAZARD_COST } : {}),
    }));
    return {
        schemaVersion: 1,
        areas,
        links: [
            ...walkLinks(level, { ...movingSectors(level), locked: doorLocks(level), switches }),
            ...teleportLinks(level),
        ],
    };
}
