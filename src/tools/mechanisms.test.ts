import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { mechanismPins } from './mechanisms.js';
import { sectorEdges } from './sectors.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

const shotgun = { id: 'thing_1', label: 'Shotgun', world: [64, 0, 64] as [number, number, number] };

function pins(...args: Parameters<typeof twoRoomsLumps>) {
    return mechanismPinsOf(twoRoomsLumps(...args));
}

function mechanismPinsOf(lumps: ReturnType<typeof twoRoomsLumps>) {
    const [map] = findMaps(readWad(buildWad(lumps), 'test'));
    if (!map) throw new Error('no map');
    const level = readLevel(map);
    return mechanismPins(level, sectorEdges(level), [shotgun]);
}

describe('mechanismPins', () => {
    it('pins a door, tinted and labelled by the key a locked one needs', () => {
        expect(pins({ floor: 0, ceiling: 0 }, { special: 1 })).toMatchObject([
            { id: 'door_1', label: 'Door', category: 'doors' },
        ]);
        expect(pins({ floor: 0, ceiling: 0 }, { special: 26 })).toMatchObject([
            { label: 'Blue Key Door', tint: 'blue', context: 'Needs the blue key.' },
        ]);
    });

    it('pins a switch by what it moves, and the door it opens says where the switch is', () => {
        /* the shared line is a switch (S1 open door, type 103) opening the east room, tagged 7 */
        const found = pins({ floor: 0, ceiling: 0, tag: 7 }, { special: 103, tag: 7 });
        expect(found.find(p => p.category === 'switches')).toMatchObject({
            label: 'Door Switch',
            context: expect.stringMatching(/^Opens a door about \d+ m east of the Shotgun\.$/),
        });
        expect(found.find(p => p.category === 'doors')?.context).toMatch(
            /^Opened by pressing a switch /,
        );
    });

    it('labels a wall you shoot, and skips plain lines', () => {
        expect(
            pins({ floor: 0, ceiling: 0, tag: 3 }, { special: 46, tag: 3 }).map(p => p.label),
        ).toContain('Shootable Switch');
        expect(pins({ floor: 0 })).toEqual([]);
    });

    it('DOOM-13: tints a door by its key only while nothing unlocked also opens it', () => {
        /* the east room (tag 7) opened by the west wall's blue-locked switch (133) */
        const door = (line: { special?: number; tag?: number }, wall: number) =>
            mechanismPinsOf(
                twoRoomsLumps({ floor: 0, ceiling: 0, tag: 7 }, line, {
                    westWall: { special: wall, tag: 7 },
                }),
            ).find(p => p.category === 'doors');
        expect(door({}, 133)).toMatchObject({ label: 'Blue Key Door', tint: 'blue' });
        /* a plain door face (1) opens it too: no key needed */
        expect(door({ special: 1 }, 133)?.label).toBe('Door');
        expect(door({ special: 1 }, 133)).not.toHaveProperty('tint');
        /* a yellow face and a blue switch: either key, so no one colour */
        expect(door({ special: 27 }, 133)).not.toHaveProperty('tint');
        /* Boom's any-key door (DR, key field 0) has no colour either */
        expect(door({ special: 0x3806 }, 0)).not.toHaveProperty('tint');
        /* a teleporter aimed at the door sector moves nothing: still the blue switch's alone */
        expect(door({ special: 97, tag: 7 }, 133)).toMatchObject({ tint: 'blue' });
    });
});
