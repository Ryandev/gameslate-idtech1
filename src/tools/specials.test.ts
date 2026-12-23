import { describe, expect, it } from 'vitest';
import { isOneTimeSwitch, isSecretSector, lineRole, lineTrigger } from './specials.js';

describe('isSecretSector', () => {
    it.each([
        [0, false],
        [9, true],
        [8, false],
        [17, false],
        /* Boom generalized: secret bit alone, with lighting, with damage */
        [0x80, true],
        [0x80 | 1, true],
        [0x80 | 0x40, true],
        /* Boom keeps 9 in the lighting bits as a secret too */
        [0x20 | 9, true],
        [0x40, false],
    ])('special %i → %s', (special, secret) => {
        expect(isSecretSector(special)).toBe(secret);
    });
});

describe('lineRole', () => {
    it.each([
        [0, { role: 'none' }],
        [1, { role: 'door' }],
        [117, { role: 'door' }],
        [26, { role: 'keyDoor', key: 'blue' }],
        [34, { role: 'keyDoor', key: 'yellow' }],
        [33, { role: 'keyDoor', key: 'red' }],
        [135, { role: 'keyDoor', key: 'red' }],
        [11, { role: 'exit', secret: false }],
        [51, { role: 'exit', secret: true }],
        [198, { role: 'exit', secret: true }],
        /* Boom generalized door, then locked doors: red card (key 1), yellow skull (key 6) */
        [0x3c00, { role: 'door' }],
        [0x3800 | (1 << 6), { role: 'keyDoor', key: 'red' }],
        [0x3800 | (6 << 6), { role: 'keyDoor', key: 'yellow' }],
        [0x3800, { role: 'keyDoor', key: 'any' }],
    ])('special %i', (special, role) => {
        expect(lineRole(special)).toEqual(role);
    });
});

describe('lineTrigger', () => {
    it.each([
        /* the two that raise a floor and take its texture: 20 is a switch, 22 a line walked over */
        [20, { activation: 'switch', action: 'floor' }],
        [22, { activation: 'walk', action: 'floor' }],
        [46, { activation: 'shoot', action: 'door' }],
        [1, { activation: 'door', action: 'door' }],
    ])('special %i', (special, trigger) => {
        expect(lineTrigger(special)).toEqual(trigger);
    });
});

describe('isOneTimeSwitch (DOOM-25)', () => {
    /* from doomwiki.org/wiki/Linedef_type, checked against dsda-doom's P_UseSpecialLine */
    const ONCE = [
        7, 9, 14, 15, 18, 20, 21, 23, 24, 29, 41, 47, 49, 50, 55, 71, 101, 102, 103, 111, 112, 113,
        122, 127, 131, 133, 135, 137, 140,
    ];
    const AGAIN = [
        42, 43, 45, 46, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 99, 114, 115, 116, 123, 132,
        134, 136,
    ];
    const VANILLA = Array.from({ length: 142 }, (_, i) => i);

    it('is true of every vanilla switch and shot wall that works once, and of nothing else', () => {
        expect(VANILLA.filter(isOneTimeSwitch)).toEqual(ONCE);
    });

    it('has an answer for every vanilla switch the Map pins', () => {
        const pinned = VANILLA.filter(special => {
            const t = lineTrigger(special);
            return (t?.activation === 'switch' || t?.activation === 'shoot') && t.action !== 'exit';
        });
        expect(pinned).toEqual([...ONCE, ...AGAIN].sort((a, b) => a - b));
    });

    it('goes by the trigger of a Boom generalized line: S1 and G1 alone', () => {
        /* W1, WR, S1, SR, G1, GR, D1, DR, at both ends of the generalized range */
        const triggers = (base: number) =>
            [0, 1, 2, 3, 4, 5, 6, 7].filter(t => isOneTimeSwitch(base + t));
        expect(triggers(0x2f80)).toEqual([2, 4]);
        expect(triggers(0x7ff8)).toEqual([2, 4]);
        expect(triggers(0x2f78)).toEqual([]);
        expect(triggers(0x8000)).toEqual([]);
    });
});
