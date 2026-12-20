/* Map pins (registry landmarks) from THINGS, exit lines and secret sectors. */
import type { Condition, LandmarkKind, MapLandmark } from '@gameslate/sdk';
import { getSector, getSectorAt, sideSector, type Level, type Vertex } from './level.js';
import { interiorPoint, type Edge } from './sectors.js';
import { linkPins } from './links.js';
import { mechanismPins } from './mechanisms.js';
import { describeSecret } from './secrets.js';
import { isSecretSector, lineRole } from './specials.js';
import { itemPresentFlag } from '../things.js';
import { distance } from './distance.js';

/* THINGS option bits (doomwiki.org/wiki/Thing). */
const SKILL_EASY = 0x1;
const SKILL_MEDIUM = 0x2;
const SKILL_HARD = 0x4;
const MULTIPLAYER_ONLY = 0x10;
const PLAYER_1_START = 1;

/* state.difficulty values, by the THINGS skill bit that spawns on them. */
const SKILL_DIFFICULTIES: [number, string[]][] = [
    [SKILL_EASY, ['itytd', 'hntr']],
    [SKILL_MEDIUM, ['hmp']],
    [SKILL_HARD, ['uv', 'nm']],
];

/** Every single-player skill, easiest first. */
export const ALL_SKILLS: readonly string[] = SKILL_DIFFICULTIES.flatMap(([, d]) => d);

type SkillGate = { kind: 'always' } | { kind: 'never' } | { kind: 'gated'; hiddenWhen: Condition };

function anyDifficulty(difficulties: string[]): Condition {
    const conditions = difficulties.map(d => ({ difficulty: d }));
    const [only] = conditions;
    return conditions.length === 1 && only ? only : { any: conditions };
}

/** The single-player skills (state.difficulty values) that spawn a thing. */
export function spawnSkills(flags: number): string[] {
    if (flags & MULTIPLAYER_ONLY) return [];
    return SKILL_DIFFICULTIES.filter(([bit]) => flags & bit).flatMap(([, d]) => d);
}

/** Which single-player skills spawn a thing, as a condition that hides its pin on the others. */
export function skillGate(flags: number): SkillGate {
    if (flags & MULTIPLAYER_ONLY) return { kind: 'never' };
    const shown = spawnSkills(flags);
    const hidden = SKILL_DIFFICULTIES.filter(([bit]) => !(flags & bit)).flatMap(([, d]) => d);
    if (shown.length === 0) return { kind: 'never' };
    if (hidden.length === 0) return { kind: 'always' };
    const hiddenWhen =
        shown.length < hidden.length ? { not: anyDifficulty(shown) } : anyDifficulty(hidden);
    return { kind: 'gated', hiddenWhen };
}

/* Every Doom pickup, in the Doom pack's pin categories (catalogue.ts) the player filters by. */
const PICKUPS = new Map<
    number,
    { label: string; kind: LandmarkKind; category: string; tint?: 'blue' | 'yellow' | 'red' }
>([
    [5, { label: 'Blue Keycard', kind: 'objective', category: 'keys', tint: 'blue' }],
    [6, { label: 'Yellow Keycard', kind: 'objective', category: 'keys', tint: 'yellow' }],
    [13, { label: 'Red Keycard', kind: 'objective', category: 'keys', tint: 'red' }],
    [40, { label: 'Blue Skull Key', kind: 'objective', category: 'keys', tint: 'blue' }],
    [39, { label: 'Yellow Skull Key', kind: 'objective', category: 'keys', tint: 'yellow' }],
    [38, { label: 'Red Skull Key', kind: 'objective', category: 'keys', tint: 'red' }],
    [2005, { label: 'Chainsaw', kind: 'poi', category: 'weapons' }],
    [2001, { label: 'Shotgun', kind: 'poi', category: 'weapons' }],
    [82, { label: 'Super Shotgun', kind: 'poi', category: 'weapons' }],
    [2002, { label: 'Chaingun', kind: 'poi', category: 'weapons' }],
    [2003, { label: 'Rocket Launcher', kind: 'poi', category: 'weapons' }],
    [2004, { label: 'Plasma Rifle', kind: 'poi', category: 'weapons' }],
    [2006, { label: 'BFG 9000', kind: 'poi', category: 'weapons' }],
    [8, { label: 'Backpack', kind: 'poi', category: 'powerups' }],
    [2022, { label: 'Invulnerability', kind: 'poi', category: 'powerups' }],
    [2023, { label: 'Berserk', kind: 'poi', category: 'powerups' }],
    [2024, { label: 'Partial Invisibility', kind: 'poi', category: 'powerups' }],
    [2025, { label: 'Radiation Suit', kind: 'poi', category: 'powerups' }],
    [2026, { label: 'Computer Area Map', kind: 'poi', category: 'powerups' }],
    [2045, { label: 'Light Amplification Visor', kind: 'poi', category: 'powerups' }],
    [83, { label: 'Megasphere', kind: 'poi', category: 'powerups' }],
    [2013, { label: 'Soulsphere', kind: 'poi', category: 'powerups' }],
    [2018, { label: 'Green Armor', kind: 'poi', category: 'armor' }],
    [2019, { label: 'Blue Armor', kind: 'poi', category: 'armor' }],
    [2012, { label: 'Medikit', kind: 'poi', category: 'health' }],
    [2011, { label: 'Stimpack', kind: 'poi', category: 'health' }],
    [2048, { label: 'Box of Bullets', kind: 'poi', category: 'ammo' }],
    [2049, { label: 'Box of Shells', kind: 'poi', category: 'ammo' }],
    [2046, { label: 'Box of Rockets', kind: 'poi', category: 'ammo' }],
    [17, { label: 'Cell Pack', kind: 'poi', category: 'ammo' }],
    [2007, { label: 'Clip', kind: 'poi', category: 'ammo_small' }],
    [2008, { label: '4 Shotgun Shells', kind: 'poi', category: 'ammo_small' }],
    [2010, { label: 'Rocket', kind: 'poi', category: 'ammo_small' }],
    [2047, { label: 'Energy Cell', kind: 'poi', category: 'ammo_small' }],
    [2014, { label: 'Health Bonus', kind: 'poi', category: 'bonuses' }],
    [2015, { label: 'Armor Bonus', kind: 'poi', category: 'bonuses' }],
]);

/** Every pin category a pickup pin can carry (the pack must declare each). */
export const PICKUP_CATEGORIES: ReadonlySet<string> = new Set(
    [...PICKUPS.values()].map(p => p.category),
);

/** Collected once the item placed here has left the level (the live source's present-flag). */
function pickedUp(thing: { x: number; y: number; type: number }): Condition {
    return { not: { flag: itemPresentFlag(thing.x, thing.y, thing.type) } };
}

function worldAt(level: Level, p: Vertex, sector: number): [number, number, number] {
    return [p.x, getSector(level, sector).floor, p.y];
}

function playerStart(level: Level): MapLandmark[] {
    /* Player starts ignore skill flags; with several, the engine spawns the player at the last. */
    const index = level.things.map(t => t.type).lastIndexOf(PLAYER_1_START);
    const start = level.things[index];
    if (!start) return [];
    const world = worldAt(level, start, getSectorAt(level, start.x, start.y));
    return [
        { id: `thing_${index}`, label: 'Player Start', world, kind: 'entry', spoilerFree: true },
    ];
}

/* Rows of identical pickups (a stack of keycards, a cluster of backpacks) read as one pin. */
const PICKUP_MERGE_DISTANCE = 64;
/* Exit switches are often built from several adjacent exit lines; one pin covers them. */
const EXIT_MERGE_DISTANCE = 128;

/** An equivalent pin (same label and skill gating) already within `within`, if any. */
function twinNear(pins: MapLandmark[], pin: MapLandmark, within: number): MapLandmark | undefined {
    const gating = JSON.stringify(pin.hiddenWhen);
    return pins.find(
        p =>
            p.label === pin.label &&
            JSON.stringify(p.hiddenWhen) === gating &&
            distance(p.world[0] - pin.world[0], p.world[2] - pin.world[2]) < within,
    );
}

const hasTwinNear = (pins: MapLandmark[], pin: MapLandmark, within: number): boolean =>
    twinNear(pins, pin, within) !== undefined;

/* A merged pin is collected once every item it stands for is. */
function alsoCollectedBy(pin: MapLandmark, condition: Condition): void {
    const existing = pin.collectedBy;
    if (!existing) pin.collectedBy = condition;
    else if ('all' in existing) existing.all.push(condition);
    else pin.collectedBy = { all: [existing, condition] };
}

function pickups(level: Level): MapLandmark[] {
    const pins: MapLandmark[] = [];
    level.things.forEach((thing, index) => {
        const pickup = PICKUPS.get(thing.type);
        const gate = skillGate(thing.flags);
        if (!pickup || gate.kind === 'never') return;
        const world = worldAt(level, thing, getSectorAt(level, thing.x, thing.y));
        /* the category as PICKUPS writes it, where plugin/pin-categories.test.ts reads it */
        const { label, kind, tint, ...filed } = pickup;
        const pin: MapLandmark = {
            id: `thing_${index}`,
            label,
            world,
            kind,
            ...filed,
            ...(tint ? { tint } : {}),
            collectedBy: pickedUp(thing),
        };
        if (gate.kind === 'gated') pin.hiddenWhen = gate.hiddenWhen;
        const twin = twinNear(pins, pin, PICKUP_MERGE_DISTANCE);
        if (twin) alsoCollectedBy(twin, pickedUp(thing));
        else pins.push(pin);
    });
    return pins;
}

function exits(level: Level): MapLandmark[] {
    const pins: MapLandmark[] = [];
    level.linedefs.forEach((line, index) => {
        const role = lineRole(line.special);
        const a = level.vertices[line.v1];
        const b = level.vertices[line.v2];
        const sector = sideSector(level, line, 0);
        if (role.role !== 'exit' || !a || !b || sector === undefined) return;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const pin: MapLandmark = {
            id: `exit_${index}`,
            label: role.secret ? 'Secret Exit' : 'Exit',
            world: worldAt(level, mid, sector),
            kind: 'exit',
        };
        if (!hasTwinNear(pins, pin, EXIT_MERGE_DISTANCE)) pins.push(pin);
    });
    return pins;
}

/** The decoder streams `secrets` as a little-endian bitset over sector indices. */
export function secretCollectedBy(sector: number): Condition {
    return { bit: { set: 'secrets', index: sector >> 3, mask: 1 << (sector & 7) } };
}

/* Notable pins to describe a secret's position by (the small stuff would be noise). */
const SMALL_CATEGORIES = new Set(['ammo_small', 'bonuses']);
const isAnchor = (p: MapLandmark) =>
    p.kind !== 'calibration' && !SMALL_CATEGORIES.has(p.category ?? '');

function secrets(level: Level, edges: Edge[][], named: readonly MapLandmark[]): MapLandmark[] {
    const sectors = level.sectors.flatMap((s, i) => (isSecretSector(s.special) ? [i] : []));
    return sectors.map((index, n) => {
        const point = interiorPoint(edges[index] ?? []);
        if (!point) throw new Error(`${level.name}: secret sector ${index} has no boundary`);
        const context = describeSecret(
            level,
            { sector: index, ordinal: n + 1, total: sectors.length, point },
            named.filter(p => isAnchor(p) && getSectorAt(level, p.world[0], p.world[2]) !== index),
        );
        return {
            id: `secret_${index}`,
            label: 'Secret',
            world: worldAt(level, point, index),
            kind: 'poi',
            category: 'secrets',
            collectedBy: secretCollectedBy(index),
            context,
        };
    });
}

/* An item lying inside a secret says so (its secret's pin explains how to get in). */
function noteItemsInSecrets(
    level: Level,
    items: MapLandmark[],
    secretPins: readonly MapLandmark[],
): void {
    for (const item of items) {
        const sector = getSectorAt(level, item.world[0], item.world[2]);
        const secret = secretPins.find(p => p.id === `secret_${sector}`);
        const ordinal = secret?.context?.match(/^Secret (\d+) of/)?.[1];
        if (ordinal)
            item.context = `Inside secret ${ordinal} (sector ${sector}); that secret's pin says how to get in.`;
    }
}

export function levelToLandmarks(level: Level, edges: Edge[][]): MapLandmark[] {
    const items = pickups(level);
    const others = [...playerStart(level), ...items, ...exits(level)];
    const secretPins = secrets(level, edges, others);
    noteItemsInSecrets(level, items, secretPins);
    const mechanisms = mechanismPins(level, edges, others.filter(isAnchor));
    const all = [...others, ...secretPins, ...mechanisms];
    linkPins(level, all);
    return all;
}
