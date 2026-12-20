import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { describeSecret, relativeTo } from './secrets.js';
import { lineTrigger } from './specials.js';
import { buildWad, int16s, squareRoomLumps, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

const pin = (label: string, x: number, y: number) => ({
    id: label,
    label,
    world: [x, 0, y] as [number, number, number],
});

describe('lineTrigger', () => {
    it.each([
        [1, { activation: 'door', action: 'door' }],
        [103, { activation: 'switch', action: 'door' }],
        [88, { activation: 'walk', action: 'lift' }],
        /* DOOM-19: the perpetual lifts, and the switched floors Freedoom's levels use */
        [53, { activation: 'walk', action: 'lift' }],
        [87, { activation: 'walk', action: 'lift' }],
        [9, { activation: 'switch', action: 'floor' }],
        [14, { activation: 'switch', action: 'floor' }],
        [15, { activation: 'switch', action: 'floor' }],
        [45, { activation: 'switch', action: 'floor' }],
        [60, { activation: 'switch', action: 'floor' }],
        [66, { activation: 'switch', action: 'floor' }],
        [67, { activation: 'switch', action: 'floor' }],
        [68, { activation: 'switch', action: 'floor' }],
        [46, { activation: 'shoot', action: 'door' }],
        [97, { activation: 'walk', action: 'teleport' }],
        /* Boom generalized floor, switch-once trigger (low bits 2) */
        [0x6002, { activation: 'switch', action: 'floor' }],
        [0, null],
    ])('type %d', (special, expected) => expect(lineTrigger(special)).toEqual(expected));
});

describe('relativeTo', () => {
    it("names the nearest pin with Doom's compass (north is +y) and metres", () => {
        const named = [pin('Shotgun', 0, 0), pin('Exit', 2000, 2000)];
        expect(relativeTo({ x: 320, y: 320 }, named)).toBe('about 14 m north-east of the Shotgun');
        expect(relativeTo({ x: 0, y: -320 }, named)).toBe('about 10 m south of the Shotgun');
        expect(relativeTo({ x: 10, y: 10 }, named)).toBe('right by the Shotgun');
        expect(relativeTo({ x: 0, y: 0 }, [])).toBeUndefined();
    });
});

describe('describeSecret', () => {
    it('says which secret it is and where, for the AI to tell them apart', () => {
        const [map] = findMaps(readWad(buildWad(squareRoomLumps([], { special: 9 })), 'test'));
        if (!map) throw new Error('no map');
        const text = describeSecret(
            readLevel(map),
            { sector: 0, ordinal: 1, total: 1, point: { x: 128, y: 128 } },
            [pin('Blue Keycard', 128, -192)],
        );
        expect(text).toBe(
            "Secret 1 of 1 on this map (sector 0). It's about 10 m north of the Blue Keycard.",
        );
    });
});

describe('describeSecret beside more lines than a call takes arguments', () => {
    /* The sandbox refuses a call of more than 65535 arguments; Node overflows its stack here. */
    const MANY_LINES = 300_000;

    it('still says the secret is sunken', () => {
        const lumps = twoRoomsLumps({ floor: 64 }).map(l =>
            l.name === 'LINEDEFS' && l.data
                ? {
                      ...l,
                      data: Buffer.concat([
                          l.data,
                          int16s(
                              Array.from({ length: MANY_LINES }, () => [2, 3, 4, 0, 0, 3, 4]),
                              true,
                          ),
                      ]),
                  }
                : l,
        );
        const [map] = findMaps(readWad(buildWad(lumps), 'test'));
        if (!map) throw new Error('no map');
        const text = describeSecret(
            readLevel(map),
            { sector: 0, ordinal: 1, total: 1, point: { x: 64, y: 64 } },
            [],
        );
        expect(text).toContain("It's sunken, below the floor around it.");
    });
});

describe('describeSecret through a door', () => {
    const ML_SECRET = 0x20;
    const TWO_SIDED = 0x4;
    const MANUAL_DOOR = 1;
    it.each([
        [TWO_SIDED, 'Through a door (press Use).'],
        [
            TWO_SIDED | ML_SECRET,
            'Through a hidden door: it looks like a plain wall; press Use on it.',
        ],
    ])('line flags %i', (flags, sentence) => {
        const lumps = twoRoomsLumps({ floor: 0 }, { flags, special: MANUAL_DOOR });
        const [map] = findMaps(readWad(buildWad(lumps), 'test'));
        if (!map) throw new Error('no map');
        const text = describeSecret(
            readLevel(map),
            { sector: 1, ordinal: 1, total: 1, point: { x: 192, y: 64 } },
            [],
        );
        expect(text).toContain(sentence);
    });
});

describe("a secret's card", () => {
    /* the core's spot card splits like this and shows catalogue.ts's `cardSentences` (2) of them */
    const cardOf = (text: string) => text.split(/(?<=[.?!])\s+/).slice(0, 2).join(' ');

    it('says which secret and where, not how it opens, even with no pin nearby', () => {
        const HIDDEN_DOOR = { flags: 0x4 | 0x20, special: 1 }; /* two-sided, ML_SECRET, manual door */
        const lumps = twoRoomsLumps({ floor: 0 }, HIDDEN_DOOR);
        const [map] = findMaps(readWad(buildWad(lumps), 'test'));
        if (!map) throw new Error('no map');
        const text = describeSecret(
            readLevel(map),
            { sector: 1, ordinal: 1, total: 1, point: { x: 192, y: 64 } },
            [],
        );
        expect(text).toContain('Through a hidden door');
        expect(cardOf(text)).toBe(
            'Secret 1 of 1 on this map (sector 1). No notable pin outside it to place it by; its marker shows where.',
        );
    });
});
