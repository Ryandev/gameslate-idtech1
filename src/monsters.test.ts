import { describe, expect, it } from 'vitest';
import { dropName, findMonster, isBossOn, MONSTERS, monsterName } from './monsters.js';
import { namesFor } from './names.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { liveEnemies, type RawThing } from './things.js';

const FIXED = 65536;
const NOWHERE = { level: 'E1M1', player: null };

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
        fullHealth: 10,
        awake: null,
        spawn: { x: 0, y: 0, type },
    });
    const labels = (types: number[], names: 'doom' | 'freedoom') =>
        liveEnemies(types.map(thing), names, NOWHERE).map(e => e.label);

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
        expect(liveEnemies([imp], 'freedoom', NOWHERE)).toEqual([
            { id: 'mobj_bb90', label: 'Serpentipede', x: 320, y: 8, z: -128, headingDeg: 0, health: { left: 10, full: 10 } },
        ]);
    });
});

describe("DOOM-33: a monster's health on the Map, and a boss's bar while it's after someone", () => {
    const BARON = 3003;
    const MASTERMIND = 7;
    const CYBERDEMON = 16;
    const monster = (type: number, over: Partial<RawThing> = {}): RawThing => ({
        addr: 0x1000n,
        x: 0,
        y: 0,
        z: 0,
        angle: 0,
        doomednum: type,
        flags: O.mf.countKill,
        health: 700,
        fullHealth: 1000,
        awake: true,
        spawn: { x: 0, y: 0, type },
        ...over,
    });
    const shown = (t: RawThing, level = 'MAP01') =>
        liveEnemies([t], 'doom', { level, player: null })[0];

    it('gives what a hurt one has left and began with, and no full amount where none is certain', () => {
        expect(shown(monster(3001))?.health).toEqual({ left: 700, full: 1000 });
        expect(shown(monster(3001, { fullHealth: null }))?.health).toEqual({ left: 700 });
        /* an engine whose table a patch emptied: no bar can be filled by it */
        expect(shown(monster(3001, { fullHealth: 0 }))?.health).toEqual({ left: 700 });
    });

    it('sends no dead one', () => {
        expect(shown(monster(CYBERDEMON, { health: 0 }))).toBeUndefined();
        expect(shown(monster(CYBERDEMON, { flags: O.mf.countKill | O.mf.corpse }))).toBeUndefined();
    });

    it("gives one on the player's side no bar, a boss's kind included", () => {
        const friend = shown(monster(CYBERDEMON, { flags: O.mf.countKill | O.mf.friend }));
        expect(friend?.label).toBe('Cyberdemon');
        expect(friend).not.toHaveProperty('health');
        expect(friend).not.toHaveProperty('boss');
    });

    it.each([
        [CYBERDEMON, 'MAP01', true],
        [CYBERDEMON, 'E2M8', true],
        [MASTERMIND, 'E3M8', true],
        [BARON, 'E1M8', true],
        [BARON, 'E2M8', false],
        [BARON, 'E1M7', false],
        [BARON, 'MAP08', false],
        [3001, 'E1M8', false],
        /* MAP07's two kinds open its floors, and are bosses nowhere */
        [67, 'MAP07', false],
        [68, 'MAP07', false],
    ])('type %i on %s: a boss is %s', (type, level, boss) => {
        const found = shown(monster(type), level);
        expect(found?.health).toBeDefined();
        expect(found?.boss).toBe(boss ? true : undefined);
        /* before it has noticed anyone, or with that unread, it's a monster like the rest */
        for (const awake of [false, null])
            expect(shown(monster(type, { awake }), level)?.boss).toBeUndefined();
    });

    it('marks no more than the three nearest the player', () => {
        const at = (x: number, i: number) => monster(CYBERDEMON, { addr: BigInt(i + 1), x: x * FIXED });
        const marked = (player: { x: number; y: number } | null) =>
            liveEnemies([500, -20, 300, 0, 900].map(at), 'doom', { level: 'MAP01', player })
                .filter(e => e.boss)
                .map(e => e.x);
        expect(marked({ x: 800 * FIXED, y: 0 })).toEqual([500, 300, 900]);
        expect(marked(null)).toEqual([-20, 300, 0]);
    });
});

/* dsda-doom's own: MF2_E1M8BOSS, MF2_E2M8BOSS and MF2_E3M8BOSS (dsda/global.c) */
describe("DOOM-34: the bosses are the kinds an episode's last fight is", () => {
    it('are three, one of them only on its own level', () => {
        const on = (level: string) => MONSTERS.filter(m => isBossOn(m, level)).map(m => m.type);
        expect(MONSTERS.filter(m => m.boss).map(m => m.type)).toEqual([3003, 7, 16]);
        expect(on('E1M8')).toEqual([3003, 7, 16]);
        expect(on('MAP30')).toEqual([7, 16]);
    });
});
