import fs from 'node:fs';
import {
    GameManifestSchema,
    createEvaluationContext,
    evaluate,
    getActiveChips,
    layoutCounterIds,
    layoutSlotViews,
    type GameState,
} from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from './catalogue.js';
import { decodeDoomSnapshot } from './decode.js';
import { rawSnapshot } from './decode-fixture.js';
import { ALL_NAMED, doomNamesIn, FREEDOOM_NAMES } from './doom-names-in.js';
import { OPTIONAL_ICONS } from './icons.js';
import {
    AMMO_NAMES,
    DOOM_SKILLS,
    findSkillLabel,
    GAME_NAMES,
    idIn,
    SKILL_NAMES,
    WEAPON_NAMES,
    type GameNames,
} from './names.js';
import pack from './pack.js';
import { skillGate } from './tools/pins.js';
import { DSDA_0_30_1 as O } from './offsets.js';

/* everything the Inventory draws for a state: each slot's item and each Ammo card, by label */
function inventoryLabels(state: GameState): string[] {
    const ctx = createEvaluationContext(catalogue, state);
    return catalogue.inventoryLayouts.flatMap(layout => {
        if (layout.kind === 'slotGrid') {
            return layoutSlotViews(layout, state, ctx).map(
                v => catalogue.items.find(i => i.id === v.id)?.label ?? `no item ${v.id}`,
            );
        }
        if (layout.id !== 'ammo') return [];
        return layoutCounterIds(layout, state).map(
            id => catalogue.counters.find(c => c.id === id)?.label ?? `no counter ${id}`,
        );
    });
}

const everything = (names: GameNames) =>
    decodeDoomSnapshot(
        rawSnapshot({ names, cards: Array(6).fill(1), weaponOwned: Array(9).fill(1), backpack: 1 }),
    );

describe('DOOM-18: the names table', () => {
    it("names every pickup a map places in both games, and Freedoom's own names apart from Doom's", () => {
        for (const named of ALL_NAMED) {
            expect(named.doom.length).toBeGreaterThan(0);
            expect(named.freedoom.length).toBeGreaterThan(0);
        }
        /* only what Freedoom keeps Doom's word for, and nothing of Doom's names a Freedoom thing */
        expect(ALL_NAMED.filter(n => n.doom === n.freedoom).map(n => n.doom)).toEqual([
            'Backpack',
            'Fist',
            'Bullets',
            'Shells',
        ]);
        expect([...FREEDOOM_NAMES].flatMap(doomNamesIn)).toEqual([]);
    });

    it("gives a thing Freedoom names apart its own id in Freedoom, and Doom's id everywhere else", () => {
        expect(idIn('pistol', WEAPON_NAMES.pistol, 'freedoom')).toBe('freedoom_pistol');
        expect(idIn('pistol', WEAPON_NAMES.pistol, 'doom')).toBe('pistol');
        expect(idIn('fist', WEAPON_NAMES.fist, 'freedoom')).toBe('fist');
        expect(idIn('shells', AMMO_NAMES.shells, 'freedoom')).toBe('shells');
    });

    it("finds a Doom name in text, but not inside Freedoom's", () => {
        expect(doomNamesIn('Get the Blue Keycard')).toEqual(['Blue Keycard']);
        expect(doomNamesIn("It's about 9 m north of the Shotgun.")).toEqual(['Shotgun']);
        expect(doomNamesIn('the Pump-action Shotgun and a Box of Shotgun Shells')).toEqual([]);
        expect(doomNamesIn("the super shotgun's picture")).toContain('Super Shotgun');
        expect(doomNamesIn("the double-barrelled shotgun's picture")).toEqual([]);
        /* Doom's names that hold a word Freedoom shares */
        expect(doomNamesIn('north of the Box of Shells.')).toEqual(['Box of Shells']);
        expect(doomNamesIn('a Box of Bullets')).toEqual(['Box of Bullets']);
        expect(doomNamesIn('4 Shotgun Shells')).toEqual(['4 Shotgun Shells']);
    });
});

describe('DOOM-18: the decoder reports whose names the game goes by', () => {
    it('in a Freedoom game, its own ids for what Freedoom names apart', () => {
        const s = decodeDoomSnapshot(
            rawSnapshot({ names: 'freedoom', cards: [1, 0, 0, 0, 0, 1], readyWeapon: 1 }),
        );
        expect(s.variant).toBe('freedoom');
        expect(s.inventory).toEqual([
            'freedoom_blue_keycard',
            'freedoom_red_skull',
            'fist',
            'freedoom_pistol',
            'freedoom_shotgun',
        ]);
        expect(s.equipped).toBe('freedoom_pistol');
        expect(s.counters).toMatchObject({
            bullets: 40,
            shells: 12,
            freedoom_cells: 0,
            freedoom_cellsMax: 300,
            freedoom_rockets: 0,
            freedoom_rocketsMax: 50,
        });
        expect(s.counters).not.toHaveProperty('rockets');
        expect(s.counters).not.toHaveProperty('cells');
    });

    it("in Doom, Doom's ids", () => {
        const s = decodeDoomSnapshot(rawSnapshot({ names: 'doom', readyWeapon: 1 }));
        expect(s.variant).toBe('doom');
        expect(s.inventory).toEqual(['blue_keycard', 'red_skull', 'fist', 'pistol', 'shotgun']);
        expect(s.equipped).toBe('pistol');
        expect(s.counters).toMatchObject({ rockets: 0, cells: 0 });
        expect(s.counters).not.toHaveProperty('freedoom_rockets');
    });

    it.each(['doom', 'freedoom'] as const)('says so on the title too (%s)', names => {
        const title = decodeDoomSnapshot(rawSnapshot({ names, gamestate: O.gamestate.demoscreen }));
        expect(title.phase).toBe('title');
        expect(title.variant).toBe(names);
    });
});

describe('DOOM-18: the Inventory names things as the game does', () => {
    it("draws Freedoom's names in a Freedoom game, and none of Doom's", () => {
        expect(inventoryLabels(everything('freedoom'))).toEqual([
            'Fist',
            'Ripsaw',
            'Handgun',
            'Pump-action Shotgun',
            'Double-barrelled Shotgun',
            'Minigun',
            'Missile Launcher',
            'Polaric Energy Weapon',
            'SKAG 1337',
            'Blue Passcard',
            'Yellow Passcard',
            'Red Passcard',
            'Blue Skeleton Key',
            'Yellow Skeleton Key',
            'Red Skeleton Key',
            'Bullets',
            'Shells',
            'Missiles',
            'Energy',
        ]);
    });

    it("draws Doom's names in Doom", () => {
        expect(inventoryLabels(everything('doom'))).toEqual([
            'Fist',
            'Chainsaw',
            'Pistol',
            'Shotgun',
            'Super Shotgun',
            'Chaingun',
            'Rocket Launcher',
            'Plasma Rifle',
            'BFG 9000',
            'Blue Keycard',
            'Yellow Keycard',
            'Red Keycard',
            'Blue Skull Key',
            'Yellow Skull Key',
            'Red Skull Key',
            'Bullets',
            'Shells',
            'Rockets',
            'Cells',
        ]);
    });

    it("draws each game's slots on its title, with nothing held and no Ammo card", () => {
        for (const names of ['doom', 'freedoom'] as const) {
            const title = decodeDoomSnapshot(
                rawSnapshot({ names, gamestate: O.gamestate.demoscreen }),
            );
            const labels = inventoryLabels(title);
            expect(labels).toHaveLength(15);
            expect(labels.flatMap(doomNamesIn).length > 0).toBe(names === 'doom');
            expect(labels).not.toContain('Bullets');
        }
    });

    it("names the held weapon's slot, and each slot's fallback, in the game's words", () => {
        const freedoom = catalogue.items.filter(i => i.id.startsWith('freedoom_'));
        expect(freedoom.length).toBeGreaterThan(0);
        expect(freedoom.flatMap(i => [i.label, i.short ?? '']).flatMap(doomNamesIn)).toEqual([]);
        expect(freedoom.find(i => i.id === 'freedoom_super_shotgun')?.short).toBe('Double-barrel');
    });

    /* a slot shows its short name until its picture is built */
    it("gives each Freedoom item a short name of Freedoom's own", () => {
        const shorts = Object.fromEntries(
            catalogue.items.filter(i => i.id.startsWith('freedoom_')).map(i => [i.id, i.short]),
        );
        expect(shorts).toEqual({
            freedoom_blue_keycard: 'Blue pass',
            freedoom_yellow_keycard: 'Yellow pass',
            freedoom_red_keycard: 'Red pass',
            freedoom_blue_skull: 'Blue skeleton',
            freedoom_yellow_skull: 'Yellow skeleton',
            freedoom_red_skull: 'Red skeleton',
            freedoom_chainsaw: 'Ripsaw',
            freedoom_pistol: 'Handgun',
            freedoom_shotgun: 'Pump-action',
            freedoom_super_shotgun: 'Double-barrel',
            freedoom_chaingun: 'Minigun',
            freedoom_rocket_launcher: 'Missiles',
            freedoom_plasma_rifle: 'Polaric',
            freedoom_bfg9000: 'SKAG',
        });
    });

    it('gives each Freedoom Ammo card its capacity from the Freedoom state', () => {
        const state = everything('freedoom');
        const ammo = catalogue.inventoryLayouts.find(l => l.id === 'ammo');
        if (ammo?.kind !== 'counters') throw new Error('no Ammo card');
        const shown = layoutCounterIds(ammo, state).map(id =>
            catalogue.counters.find(c => c.id === id),
        );
        expect(
            shown.map(c => [c?.label, typeof c?.max === 'string' && state.counters?.[c.max]]),
        ).toEqual([
            ['Bullets', 200],
            ['Shells', 50],
            ['Missiles', 50],
            ['Energy', 300],
        ]);
        const capacities = shown.map(c => catalogue.counters.find(m => m.id === c?.max)?.label);
        expect(capacities).toEqual([
            'Bullet capacity',
            'Shell capacity',
            'Missile capacity',
            'Energy capacity',
        ]);
    });
});

describe('DOOM-18: the chips name a key as the game does', () => {
    const chips = (names: GameNames, cards: number[], lying = false) => {
        const state = decodeDoomSnapshot(rawSnapshot({ names, cards }));
        const flagged = { ...state, flags: { ...state.flags, blue_key_lying: lying } };
        const ctx = createEvaluationContext(catalogue, flagged);
        return getActiveChips(catalogue, flagged, { location: 'E1M3' }, ctx).map(c => c.label);
    };

    it("asks which door Freedoom's passcard opens, not Doom's keycard", () => {
        const freedoom = chips('freedoom', [1, 0, 0, 0, 0, 0]);
        expect(freedoom).toContain('Which door needs the Blue Passcard?');
        expect(freedoom.flatMap(doomNamesIn)).toEqual([]);
        expect(chips('doom', [1, 0, 0, 0, 0, 0])).toContain('Which door needs the Blue Keycard?');
    });

    it("doesn't ask where the blue key is while Freedoom's blue key is held", () => {
        expect(chips('freedoom', [0, 0, 0, 0, 0, 0], true)).toContain('Where is the blue key?');
        expect(chips('freedoom', [1, 0, 0, 0, 0, 0], true)).not.toContain('Where is the blue key?');
        expect(chips('freedoom', [0, 0, 0, 1, 0, 0], true)).not.toContain('Where is the blue key?');
    });
});

describe("DOOM-18: the asset list's notes name a missing picture's weapon as the game does", () => {
    it.each([
        ['doom', "the super shotgun's picture needs Doom II's IWAD: its slot shows its name"],
        [
            'freedoom',
            "the double-barrelled shotgun's picture needs Freedoom 2's IWAD: its slot shows its name",
        ],
    ] as const)('%s', (names, note) => {
        expect(OPTIONAL_ICONS.get('super_shotgun')?.(names)).toBe(note);
    });

    it.each([
        ['doom', "id's IWADs have no picture of the pistol: its slot shows its name"],
        ['freedoom', 'these IWADs have no picture of the handgun: its slot shows its name'],
    ] as const)("the pistol's, %s", (names, note) => {
        expect(OPTIONAL_ICONS.get('pistol')?.(names)).toBe(note);
    });
});

/* the registry's manifest, as the core reads it: it labels a difficulty by its id alone */
const manifest = GameManifestSchema.parse(
    JSON.parse(fs.readFileSync(new URL('../plugin/registry/games/doom/manifest.json', import.meta.url), 'utf8')),
);
const skillLabel = (difficulty: string | undefined) =>
    difficulty === undefined ? undefined : manifest.difficulties?.[difficulty]?.label;

describe('DOOM-18: the skill level is named as the game does', () => {
    /* every skill, in each game, as the decoder sends it while the player plays and while a
     * demo plays a level */
    const decoded = GAME_NAMES.flatMap(names =>
        DOOM_SKILLS.flatMap((skill, index) =>
            [
                rawSnapshot({ names, skill: index }),
                rawSnapshot({ names, skill: index, demoPlayback: 1, gamestate: O.gamestate.level }),
            ].map(raw => ({ names, skill, index, state: decodeDoomSnapshot(raw) })),
        ),
    );

    it("labels Freedoom's skill with Freedoom's name, and Doom's with Doom's", () => {
        for (const { names, skill, state } of decoded) {
            expect(state.variant).toBe(names);
            expect(skillLabel(state.difficulty), `${names} ${skill}`).toBe(SKILL_NAMES[skill][names]);
        }
        expect(decoded.filter(d => d.names === 'freedoom').map(d => skillLabel(d.state.difficulty))).toEqual(
            ['Please Don’t Kill Me!', 'Will This Hurt?', 'Bring On The Pain', 'Extreme Carnage', 'MAYHEM!'].flatMap(
                n => [n, n],
            ),
        );
        /* no Freedoom skill goes by one of Doom's names */
        const doomLabels = new Set(DOOM_SKILLS.map(s => SKILL_NAMES[s].doom));
        expect(DOOM_SKILLS.filter(s => doomLabels.has(SKILL_NAMES[s].freedoom))).toEqual([]);
    });

    it('ranks each game\'s skill as New Game lists it, and lists no difficulty no game sends', () => {
        for (const { names, index, state } of decoded) {
            const id = state.difficulty ?? `${names} skill ${index} not read`;
            expect(manifest.difficulties?.[id]?.rank, id).toBe(index);
        }
        const sent = new Set(decoded.map(d => d.state.difficulty));
        expect(Object.keys(manifest.difficulties ?? {}).filter(id => !sent.has(id))).toEqual([]);
    });

    it("tells the AI the skill by the game's own name", () => {
        for (const { names, skill, state } of decoded.filter(d => d.state.phase === 'in_stage'))
            expect(pack.describeState?.(state), `${names} ${skill}`).toContain(
                `playing on ${SKILL_NAMES[skill][names]}`,
            );
    });

    it('names no skill for a difficulty id no game sends', () => {
        expect(findSkillLabel('freedoom_fist')).toBeUndefined();
        const state = { ...decodeDoomSnapshot(rawSnapshot({ names: 'freedoom' })), difficulty: 'freedoom_fist' };
        expect(pack.describeState?.(state).filter(f => f.startsWith('playing on'))).toEqual([]);
    });

    it('shows a pin placed on the hard skills only on them, in either game', () => {
        /* THINGS bit 0x4: Ultra-Violence and Nightmare only */
        const gate = skillGate(0x4);
        if (gate.kind !== 'gated') throw new Error(`a hard-only thing is ${gate.kind}`);
        const hidden = DOOM_SKILLS.map((_, skill) =>
            GAME_NAMES.map(names => {
                const state = decodeDoomSnapshot(rawSnapshot({ names, skill }));
                return evaluate(gate.hiddenWhen, state, createEvaluationContext(catalogue, state));
            }),
        );
        expect(hidden).toEqual([
            ['met', 'met'],
            ['met', 'met'],
            ['met', 'met'],
            ['unmet', 'unmet'],
            ['unmet', 'unmet'],
        ]);
    });
});
