import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { describeSecret, relativeTo } from './secrets.js';
import { lineTrigger } from './specials.js';
import { buildWad, squareRoomLumps } from './synthetic-wad.js';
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
