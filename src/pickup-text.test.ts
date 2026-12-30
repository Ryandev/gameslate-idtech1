import fs from 'node:fs';
import path from 'node:path';
import {
    createEvaluationContext,
    evaluate,
    guardNotNull,
    type GameState,
    type MapLandmark,
    type ReferenceEntry,
} from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from './catalogue.js';
import { GAME_NAMES, PICKUP_NAMES, type GameNames } from './names.js';
import { ITEM_THINGS, PICKUP_EFFECTS, itemPinId, pickupText } from './pickup-text.js';
import { failWithoutWadUnderGolden } from './tools/golden-run.js';
import { readLevel } from './tools/level.js';
import { levelToLocation } from './tools/map.js';
import { ALL_SKILLS, spawnSkills } from './tools/pins.js';
import { buildWad, squareRoomLumps, type RoomThing } from './tools/synthetic-wad.js';
import { findMaps, readWad } from './tools/wad.js';

const SHOTGUN = 2001;
const BERSERK = 2023;
const SECRET = 9;

const pinsOf = (location: ReturnType<typeof levelToLocation>['location']): MapLandmark[] =>
    (location.map?.layers ?? []).flatMap(l => l.landmarks);

function room(things: RoomThing[], opts: Parameters<typeof squareRoomLumps>[1] = {}, names: GameNames = 'doom') {
    const [map] = findMaps(readWad(buildWad(squareRoomLumps(things, opts)), 'test'));
    guardNotNull(map, 'no map');
    return pinsOf(levelToLocation(readLevel(map), { id: 'm', names }).location);
}

const stateWith = (variant: GameNames, inventory?: string[]): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'm',
    position: null,
    objectives: {},
    flags: {},
    variant,
    ...(inventory ? { inventory } : {}),
});

/** The entry Items opens for an item, as the core picks it: the first whose `when` isn't unmet. */
function cardOf(item: string, state: GameState): ReferenceEntry | undefined {
    const ctx = createEvaluationContext(catalogue, state);
    return catalogue.itemGuide?.find(
        e => e.item === item && (!e.when || evaluate(e.when, state, ctx) !== 'unmet'),
    );
}

const sentences = (text: string) => text.split(/(?<=[.?!])\s+/).length;
const slotIds = catalogue.inventoryLayouts.flatMap(l =>
    l.kind === 'slotGrid' ? l.slots.flatMap(s => (typeof s === 'string' ? s : 'id' in s ? s.id : s.chain)) : [],
);

describe('DOOM-38: a tapped weapon or key says what it does', () => {
    it.each(slotIds)('%s: one or two sentences, held or not', item => {
        for (const held of [[item], []]) {
            const text = cardOf(item, stateWith('doom', held))?.summary ?? '';
            expect(text.length).toBeGreaterThan(20);
            expect(sentences(text)).toBeLessThanOrEqual(2);
        }
    });

    it('shows where one is only while the player lacks it, or it can’t be told', () => {
        const pin = 'item_shotgun';
        expect(cardOf('shotgun', stateWith('doom', []))?.pinId).toBe(pin);
        expect(cardOf('freedoom_shotgun', stateWith('freedoom', []))?.pinId).toBe(pin);
        expect(cardOf('shotgun', stateWith('doom'))?.pinId).toBe(pin);
        expect(cardOf('shotgun', stateWith('doom', ['shotgun']))?.pinId).toBeUndefined();
        expect(cardOf('freedoom_shotgun', stateWith('freedoom', ['freedoom_shotgun']))?.pinId).toBeUndefined();
        /* no map places these two */
        expect(cardOf('fist', stateWith('doom', []))?.pinId).toBeUndefined();
        expect(cardOf('pistol', stateWith('doom', []))?.pinId).toBeUndefined();
    });

    it("names no other item: one not found yet is kept back by the player's spoiler level", () => {
        const names = new Map(catalogue.items.map(i => [i.id, i.label]));
        const naming = (catalogue.itemGuide ?? []).flatMap(e =>
            [...names].filter(([id, name]) => id !== e.item && e.summary?.includes(name) && !names.get(e.item ?? '')?.includes(name)).map(([id]) => `${e.id} names ${id}`),
        );
        expect(naming).toEqual([]);
    });

    it("says it in the words of the game being played", () => {
        const text = (item: string, game: GameNames) => cardOf(item, stateWith(game, []))?.summary;
        expect(text('rocket_launcher', 'doom')).toContain('Rockets');
        expect(text('freedoom_rocket_launcher', 'freedoom')).toContain('Missiles');
        expect(text('fist', 'doom')).toContain('Berserk');
    });
});

describe('DOOM-38: what a pickup’s card on the Map says', () => {
    it('is something for every pickup but plain ammo', () => {
        const AMMO = [2048, 2049, 2046, 17, 2007, 2008, 2010, 2047];
        for (const names of GAME_NAMES)
            expect([...PICKUP_NAMES.keys()].filter(t => pickupText(t, names) === undefined)).toEqual(AMMO);
        expect([...PICKUP_EFFECTS.keys()].filter(t => !PICKUP_NAMES.has(t))).toEqual([]);
    });

    it('is on the pin, and one inside a secret says that too', () => {
        const things = [{ x: 64, y: 64, type: BERSERK }];
        const about = PICKUP_EFFECTS.get(BERSERK);
        expect(room(things).find(p => p.label === 'Berserk')?.context).toBe(about);
        expect(room(things, { special: SECRET }).find(p => p.label === 'Berserk')?.context).toBe(
            `${about} Inside secret 1 (sector 0); that secret's pin says how to get in.`,
        );
    });

    it('gives one pin of each item the id its card asks for, on as many skills as any', () => {
        const pins = room([
            { x: 200, y: 200, type: SHOTGUN, flags: 0x4 },
            { x: 32, y: 32, type: SHOTGUN },
        ]).filter(p => p.label === 'Shotgun');
        expect(pins.map(p => p.id)).toEqual(['thing_0', 'item_shotgun']);
    });
});

const WAD = process.env.FREEDOOM2_WAD;
failWithoutWadUnderGolden(WAD);

describe.skipIf(!WAD).each(['freedoom1', 'freedoom2'] as const)('every level of %s', name => {
    const levels = () =>
        findMaps(readWad(fs.readFileSync(path.join(path.dirname(WAD ?? ''), `${name}.wad`)), name)).map(map => {
            const level = readLevel(map);
            const { location } = levelToLocation(level, { id: `${name}.${map.name.toLowerCase()}`, names: 'freedoom' });
            return { name: map.name, level, location, pins: pinsOf(location) };
        });

    it('DOOM-37: each row of Missions has its pin, a secret’s its own; a key placed on some skills only has none', { timeout: 300_000 }, () => {
        const problems: string[] = [];
        let secrets = 0;
        for (const l of levels()) {
            for (const row of l.location.objectives ?? []) {
                const pins = l.pins.filter(p => p.requiresObjective === row.id);
                const sector = /\.secret\.(\d+)$/.exec(row.id)?.[1];
                if (sector === undefined) {
                    if ((pins.length === 0) !== (row.difficulties !== undefined)) problems.push(`${row.id}: ${pins.length} pins`);
                    continue;
                }
                secrets += 1;
                const [pin] = pins;
                if (pins.length !== 1 || pin?.id !== `secret_${sector}`) problems.push(`${row.id}: ${pins.map(p => p.id).join()}`);
                const number = /^Secret \d+ of \d+$/.exec(row.label)?.[0].toLowerCase();
                if (!number || !pin?.context?.toLowerCase().includes(`${number} on this map (sector ${sector})`))
                    problems.push(`${row.id}: "${row.label}" is not its pin's`);
                if (row.detail ? !pin?.context?.startsWith(`${row.detail}.`) : !pin?.context?.startsWith('No notable pin'))
                    problems.push(`${row.id}: "${row.detail}" is not its pin's`);
            }
            const rows = new Set(l.location.objectives?.map(o => o.id));
            for (const p of l.pins.filter(p => p.category === 'secrets'))
                if (!rows.has(p.requiresObjective ?? '')) problems.push(`${l.name}: ${p.id} has no row`);
        }
        expect(problems).toEqual([]);
        expect(secrets).toBeGreaterThan(50);
    });

    it('DOOM-38: each item it places has one pin its card can show, on a skill it is there on', { timeout: 300_000 }, () => {
        const problems: string[] = [];
        for (const l of levels()) {
            const ids = l.pins.map(p => p.id);
            if (new Set(ids).size !== ids.length) problems.push(`${l.name}: two pins share an id`);
            for (const link of l.pins.flatMap(p => p.links ?? []))
                if (!ids.includes(link.to)) problems.push(`${l.name}: a link to ${link.to}, no pin`);
            for (const [type, item] of ITEM_THINGS) {
                const placed = l.level.things.filter(t => t.type === type && spawnSkills(t.flags).length > 0);
                const pin = l.pins.find(p => p.id === itemPinId(item));
                if (placed.length > 0 !== (pin !== undefined)) problems.push(`${l.name}: ${item}`);
                if (!pin) continue;
                if (pin.label !== PICKUP_NAMES.get(type)?.freedoom || !pin.context) problems.push(`${l.name}: ${item}'s pin is ${pin.label}`);
                const most = Math.max(...placed.map(t => spawnSkills(t.flags).length));
                const shown = ALL_SKILLS.filter(d => !pin.hiddenWhen || evaluate(pin.hiddenWhen, { ...stateWith('freedoom'), difficulty: d }) === 'unmet');
                if (shown.length !== most) problems.push(`${l.name}: ${item}'s pin is there on ${shown.length} of ${most}`);
            }
        }
        expect(problems).toEqual([]);
    });
});
