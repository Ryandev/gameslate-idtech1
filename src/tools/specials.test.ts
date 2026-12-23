import { describe, expect, it } from 'vitest';
import { isSecretSector, lineRole, lineTrigger } from './specials.js';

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
