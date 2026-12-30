/*
 * What the map data says about a secret, for the AI and the spot card: which one it is, where it
 * is relative to things the player can see on the map, its height, and how it opens (a hidden or
 * ordinary door, a switch or line elsewhere, a lift, a teleporter). Plain sentences, Doom's
 * compass (north is +y).
 */
import { extent, type MapLandmark } from '@mabelguide/sdk';
import { NO_SIDE, getSector, getSectorAt, type Level, type Linedef, type Vertex } from './level.js';
import { ML_SECRET, lineTrigger, type Activation, type LineTrigger } from './specials.js';
import { distance } from './distance.js';

/* Doom's world units per metre, as the Doom pack's world scale (pack.ts). */
const UNITS_PER_METRE = 32;
/* A floor this much above or below its neighbours is worth saying (Doom's max step is 24). */
const NOTABLE_HEIGHT = 24;
const TELEPORT_DESTINATION = 14;
const COMPASS = [
    'east',
    'north-east',
    'north',
    'north-west',
    'west',
    'south-west',
    'south',
    'south-east',
];

const midpoint = (level: Level, line: Linedef): Vertex => {
    const a = level.vertices[line.v1] ?? { x: 0, y: 0 };
    const b = level.vertices[line.v2] ?? a;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

const sidesOf = (level: Level, line: Linedef): Array<number | undefined> =>
    [line.right, line.left].map(s => (s === NO_SIDE ? undefined : level.sideSectors[s]));

function compass(from: Vertex, to: Vertex): string {
    const deg = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    return COMPASS[Math.round(((deg + 360) % 360) / 45) % 8] ?? 'east';
}

/** "about 9 m north-east of the Blue Armor" for the nearest of the named pins. */
export function relativeTo(point: Vertex, named: readonly MapLandmark[]): string | undefined {
    let best: { pin: MapLandmark; d: number } | undefined;
    for (const pin of named) {
        const d = distance(pin.world[0] - point.x, pin.world[2] - point.y);
        if (!best || d < best.d) best = { pin, d };
    }
    if (!best) return undefined;
    const metres = Math.max(1, Math.round(best.d / UNITS_PER_METRE));
    if (metres <= 2) return `right by the ${best.pin.label}`;
    const anchor = { x: best.pin.world[0], y: best.pin.world[2] };
    return `about ${metres} m ${compass(anchor, point)} of the ${best.pin.label}`;
}

const VERB: Record<Activation, string> = {
    walk: 'walking over a line',
    switch: 'pressing a switch',
    shoot: 'shooting a wall',
    door: 'opening a door',
};

function triggerSentence(t: LineTrigger, where: string | undefined, what: string): string {
    return `${what} by ${VERB[t.activation]}${where ? ` ${where}` : ''}.`;
}

interface SecretCtx {
    level: Level;
    sector: number;
    named: readonly MapLandmark[];
}

/* Doors straight into the secret: a door sector beside it (ceiling down to its floor) with a
 * manual door on its lines; hidden when that line shows as plain wall on the automap. */
function doorsInto(c: SecretCtx): string[] {
    const { level } = c;
    const beside = new Set<number>();
    for (const line of level.linedefs) {
        const sides = sidesOf(level, line);
        if (!sides.includes(c.sector)) continue;
        const other = sides.find(s => s !== undefined && s !== c.sector);
        if (other !== undefined) beside.add(other);
    }
    const out = new Set<string>();
    for (const door of level.linedefs) {
        const t = lineTrigger(door.special);
        if (t?.activation !== 'door') continue;
        if (!sidesOf(level, door).some(s => s !== undefined && beside.has(s))) continue;
        out.add(
            door.flags & ML_SECRET
                ? 'Through a hidden door: it looks like a plain wall; press Use on it.'
                : 'Through a door (press Use).',
        );
    }
    /* a door seen from both sides: if either face is hidden, that's what the player needs to know */
    const hidden = [...out].find(d => d.startsWith('Through a hidden door'));
    return hidden ? [hidden] : [...out];
}

/* Something elsewhere moves the secret, or a sector next to it: a switch, line or wall to shoot. */
function remoteTriggers(c: SecretCtx): string[] {
    const { level } = c;
    const tags = new Set<number>();
    const tagOf = (s: number | undefined) => (s === undefined ? 0 : getSector(level, s).tag);
    if (tagOf(c.sector)) tags.add(tagOf(c.sector));
    for (const line of level.linedefs) {
        const sides = sidesOf(level, line);
        if (sides.includes(c.sector)) for (const s of sides) if (tagOf(s)) tags.add(tagOf(s));
    }
    const out = new Set<string>();
    for (const line of level.linedefs) {
        const t = lineTrigger(line.special);
        if (!t || t.activation === 'door' || t.action === 'teleport' || !tags.has(line.tag))
            continue;
        const what =
            t.action === 'lift'
                ? 'A lift is lowered'
                : t.action === 'stairs'
                  ? 'Stairs are raised'
                  : 'The way in opens';
        out.add(triggerSentence(t, relativeTo(midpoint(level, line), c.named), what));
    }
    return [...out];
}

/* A teleporter whose destination stands in the secret. */
function teleportersInto(c: SecretCtx): string[] {
    const { level } = c;
    const { tag } = getSector(level, c.sector);
    const lands = level.things.some(
        t => t.type === TELEPORT_DESTINATION && getSectorAt(level, t.x, t.y) === c.sector,
    );
    if (!tag || !lands) return [];
    return level.linedefs
        .filter(l => l.tag === tag && lineTrigger(l.special)?.action === 'teleport')
        .slice(0, 1)
        .map(l =>
            `Reached by a teleporter ${relativeTo(midpoint(level, l), c.named) ?? ''}.`.replace(
                ' .',
                '.',
            ),
        );
}

function heightSentence(c: SecretCtx): string | undefined {
    const { level } = c;
    const { floor } = getSector(level, c.sector);
    const around: number[] = [];
    for (const line of level.linedefs) {
        const sides = sidesOf(level, line);
        if (!sides.includes(c.sector)) continue;
        for (const s of sides)
            if (s !== undefined && s !== c.sector) around.push(getSector(level, s).floor);
    }
    if (around.length === 0) return undefined;
    const heights = extent(around, 'neighbouring floor heights');
    const diff = floor - heights.min;
    const lowest = floor - heights.max;
    if (lowest >= NOTABLE_HEIGHT)
        return `It's a raised area, ${lowest} units above everything around it.`;
    if (diff <= -NOTABLE_HEIGHT && floor < heights.min)
        return `It's sunken, below the floor around it.`;
    return undefined;
}

/* where, when the map has no notable pin outside the secret to place it by */
export const NO_ANCHOR = 'No notable pin outside it to place it by; its marker shows where.';

const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "About 9 m north of the Shotgun", for the secret's row; undefined with nothing to place it by. */
export function secretWhere(point: Vertex, named: readonly MapLandmark[]): string | undefined {
    const where = relativeTo(point, named);
    return where === undefined ? undefined : capitalised(where);
}

/** The sentences for one secret: where, which one, its height, how it opens. */
export function describeSecret(
    level: Level,
    secret: { sector: number; ordinal: number; total: number; point: Vertex },
    named: readonly MapLandmark[],
): string {
    const c: SecretCtx = { level, sector: secret.sector, named };
    const where = secretWhere(secret.point, named);
    const access = [...doorsInto(c), ...remoteTriggers(c), ...teleportersInto(c)].slice(0, 3);
    return [
        /* always the first sentence: the card's goal line says which secret, and the pack's
         * `secrets` category cuts the pin's own text after one, before how it opens */
        where ? `${where}.` : NO_ANCHOR,
        `Secret ${secret.ordinal} of ${secret.total} on this map (sector ${secret.sector}).`,
        heightSentence(c),
        ...access,
    ]
        .filter((s): s is string => s !== undefined)
        .join(' ');
}
