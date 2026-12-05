import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { mechanismPins } from './mechanisms.js';
import { sectorEdges } from './sectors.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

const shotgun = { id: 'thing_1', label: 'Shotgun', world: [64, 0, 64] as [number, number, number] };

function pins(...args: Parameters<typeof twoRoomsLumps>) {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps(...args)), 'test'));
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
});
