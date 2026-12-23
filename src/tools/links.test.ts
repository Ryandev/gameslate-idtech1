import { describe, expect, it } from 'vitest';
import { readLevel } from './level.js';
import { linkPins } from './links.js';
import { mechanismPins } from './mechanisms.js';
import { sectorEdges } from './sectors.js';
import { buildWad, twoRoomsLumps } from './synthetic-wad.js';
import { findMaps, readWad } from './wad.js';

function pinsFor(...args: Parameters<typeof twoRoomsLumps>) {
    const [map] = findMaps(readWad(buildWad(twoRoomsLumps(...args)), 'test'));
    if (!map) throw new Error('no map');
    const level = readLevel(map);
    const pins = mechanismPins(level, sectorEdges(level), { mapId: 'doom.map01', named: [] });
    linkPins(level, pins);
    return pins;
}

describe('linkPins', () => {
    it('links a switch and the door it opens, both ways', () => {
        const pins = pinsFor({ floor: 0, ceiling: 0, tag: 7 }, { special: 103, tag: 7 });
        const sw = pins.find(p => p.category === 'switches');
        const door = pins.find(p => p.category === 'doors');
        expect(sw?.links).toEqual([{ label: 'Opens', to: door?.id }]);
        expect(door?.links).toEqual([{ label: 'Opened by', to: sw?.id }]);
    });

    it('adds no links to unrelated pins', () => {
        expect(pinsFor({ floor: 0, ceiling: 0 }, { special: 1 }).every(p => !p.links)).toBe(true);
    });
});
