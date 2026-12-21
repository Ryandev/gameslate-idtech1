import { describe, expect, it } from 'vitest';
import { dropName, findMonster, MONSTERS, monsterName } from './monsters.js';
import { namesFor } from './names.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { liveEnemies, type RawThing } from './things.js';

const FIXED = 65536;

describe('DOOM-17: whose names a game uses, by its IWAD', () => {
    it.each([
        ['freedoom1.wad', 'freedoom'],
        ['/games/FREEDOOM2.WAD', 'freedoom'],
        ['C:\\Games\\freedm.wad', 'freedoom'],
        ['doom.wad', 'doom'],
        ['/s/doom2.wad', 'doom'],
        ['tnt.wad', 'doom'],
        [null, 'doom'],
    ] as const)('%s is %s', (iwad, names) => {
        expect(namesFor(iwad)).toBe(names);
    });
});

describe('DOOM-17: the monster table', () => {
    const allNames = MONSTERS.flatMap(m => [m.names.doom, m.names.freedoom ?? []].flat());
    /* the weapons' names in either game, which a tip must not use */
    const WEAPON_WORDS = [
        'chainsaw',
        'pistol',
        'handgun',
        'shotgun',
        'chaingun',
        'minigun',
        'rocket',
        'missile launcher',
        'plasma',
        'polaric',
        'bfg',
        'skag',
    ];

    /* DOOM-17 lists them in the cast's order (f_finale.c's castorder), then the secret levels' */
    it("keeps the cast's order", () => {
        expect(MONSTERS.map(m => m.type)).toEqual([
            3004, 9, 65, 3001, 3002, 58, 3006, 3005, 69, 3003, 68, 71, 66, 67, 64, 7, 16, 84, 72,
        ]);
    });

    it('gives each type once', () => {
        expect(new Set(MONSTERS.map(m => m.type)).size).toBe(MONSTERS.length);
    });

    it("names every monster in Doom, and in Freedoom all but the secret levels' guests", () => {
        expect(MONSTERS.filter(m => m.names.freedoom === undefined).map(m => m.type)).toEqual([
            84, 72,
        ]);
    });

    it("writes each tip to fit the card's Tip line (400 characters), naming no monster or weapon", () => {
        for (const m of MONSTERS) {
            expect(m.tip.length, m.names.doom).toBeLessThanOrEqual(400);
            const tip = m.tip.toLowerCase();
            for (const word of [...allNames.map(n => n.toLowerCase()), ...WEAPON_WORDS])
                expect(tip, `${m.names.doom}'s tip names ${word}`).not.toContain(word);
        }
    });

    it('names a drop as each game names it', () => {
        const zombie = findMonster(3004);
        const imp = findMonster(3001);
        if (!zombie || !imp) throw new Error('no zombie or imp in the table');
        expect(dropName(zombie, 'doom')).toBe('Clip');
        expect(dropName(zombie, 'freedoom')).toBe('Bullets');
        expect(dropName(imp, 'doom')).toBeUndefined();
        const drops = (names: 'doom' | 'freedoom') =>
            [9, 65].map(type => {
                const m = findMonster(type);
                return m && dropName(m, names);
            });
        expect(drops('doom')).toEqual(['Shotgun', 'Chaingun']);
        expect(drops('freedoom')).toEqual(['Pump-action Shotgun', 'Minigun']);
        expect(monsterName(imp, 'freedoom')).toBe('Serpentipede');
    });
});

describe("DOOM-17: the Map's live dots go by the game's names", () => {
    const thing = (type: number): RawThing => ({
        addr: BigInt(type) * 16n,
        x: 0,
        y: 0,
        z: 0,
        angle: 0,
        doomednum: type,
        flags: O.mf.countKill,
        health: 10,
        spawn: { x: 0, y: 0, type },
    });
    const labels = (types: number[], names: 'doom' | 'freedoom') =>
        liveEnemies(types.map(thing), names).map(e => e.label);

    it("names Doom's monsters in Doom", () => {
        expect(labels([3001, 16, 72], 'doom')).toEqual(['Imp', 'Cyberdemon', 'Commander Keen']);
    });

    it("names Freedoom's own in Freedoom, never Doom's, and a guest it names nothing a Monster", () => {
        expect(labels([3001, 16, 72], 'freedoom')).toEqual([
            'Serpentipede',
            'Assault Tripod',
            'Monster',
        ]);
    });

    it('calls a type no table names a Monster', () => {
        expect(labels([9999], 'doom')).toEqual(['Monster']);
    });

    it('keeps its place and heading', () => {
        const imp = { ...thing(3001), x: 320 * FIXED, y: -128 * FIXED, z: 8 * FIXED };
        expect(liveEnemies([imp], 'freedoom')).toEqual([
            { id: 'mobj_bb90', label: 'Serpentipede', x: 320, y: 8, z: -128, headingDeg: 0 },
        ]);
    });
});
