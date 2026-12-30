import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEvaluationContext, referenceNow, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from './catalogue.js';
import { decodeDoomSnapshot } from './decode.js';
import { rawSnapshot } from './decode-fixture.js';
import { doomNamesIn } from './doom-names-in.js';
import { DOOM_MANUAL } from './manual.js';
import { ON_SCREEN_CALLOUTS } from './on-screen-text.js';
import { GAME_TITLES, KEY_FORMS, SKILL_LEVELS } from './manual-text.js';
import { MONSTERS } from './monsters.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import {
    AMMO_NAMES,
    BACKPACK_NAME,
    GAME_NAMES,
    KEY_NAMES,
    PICKUP_NAMES,
    WEAPON_NAMES,
    type GameNames,
    type Named,
} from './names.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/* about one line beside a picture at phone width */
const SUMMARY_MAX_CHARS = 64;

/* Every string value in a JSON tree. */
function stringsOf(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(stringsOf);
    if (value !== null && typeof value === 'object') return Object.values(value).flatMap(stringsOf);
    return [];
}

/* Every string the manual draws, whatever field it sits in. */
const manualText = (): string[] => stringsOf([DOOM_MANUAL, ON_SCREEN_CALLOUTS]);

const sectionById = (id: string) => {
    const s = DOOM_MANUAL.find(x => x.id === id);
    if (!s) throw new Error(`no section ${id}`);
    return s;
};
const entryById = (sectionId: string, id: string) => {
    const e = sectionById(sectionId).entries.find(x => x.id === id);
    if (!e) throw new Error(`no entry ${id}`);
    return e;
};
const textOf = (sectionId: string, id: string): string => stringsOf(entryById(sectionId, id)).join(' ');
const rowsOf = (sectionId: string, id: string) =>
    new Map((entryById(sectionId, id).rows ?? []).map(r => [r.label, r.detail]));

/*
 * What the first Doom's opening doesn't tell: where its episodes end (the way to Deimos, Deimos
 * over Hell, Earth overrun, the bosses that fall, the way home). Written out here as stems, not
 * read from the text under test.
 */
const TURNS: ReadonlyArray<[string, RegExp]> = [
    [
        'the way on from Phobos',
        /^(?=.*\b(deimos|(other|second|sister|next) moon)\b)(?=.*\b(reach|arriv|enter|step\w* through|pass\w* through|travel|across|went|go(es|ne)? to)\w*)/i,
    ],
    ['what lies under Deimos', /\b(hell|abyss|underworld|inferno|pit)\b|\b(float|hover|above|beneath|climb|rappel|descend)\w*/i],
    ['Earth overrun', /\bearth\b|\b(invad|invasion|overr|homeworld)\w*/i],
    [
        'a boss falls',
        /\b(boss\w*|mastermind|guardian\w*|ringleader|behind (it|the)|defeat\w*|destroy\w*|sla(y|in)\w*|vanquish\w*|beaten|(goes|went|gone) down|fall(s|en)?|fell)\b|\b(lead\w*|leader|master|chief)\b.*\b(di(es|ed)|killed|dead)\b/i,
    ],
    ['the pet at the end', /\b(daisy|rabbit|bunny|pet)\b/i],
    ['the way home', /\b(home|escap|return|way back|portal)\w*/i],
];

/*
 * Ref's Monsters section names every monster; the manual names none, so no line can tell which
 * one ends an episode. Every word of every monster's name in either game, less the words the
 * manual may say (weapon and pickup names, the Freedoom skill level "Bring On the Pain").
 */
const MAY_SAY = new Set(['shotgun', 'weapon', 'minigun', 'of', 'pain', 'large']);
const MONSTER_WORDS = [
    ...new Set(
        MONSTERS.flatMap(m => [m.names.doom, m.names.freedoom ?? ''])
            .flatMap(name => name.toLowerCase().split(/\s+/))
            .filter(word => word !== '' && !MAY_SAY.has(word)),
    ),
];
const namesWord = (text: string, word: string) =>
    new RegExp(`(^|\\W)${word.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}(e?s)?($|\\W)`, 'i').test(text);

/* every thing the manual names that Freedoom renames */
const RENAMED: Named[] = [
    ...Object.values(WEAPON_NAMES),
    ...Object.values(AMMO_NAMES),
    ...PICKUP_NAMES.values(),
    ...Object.values(KEY_FORMS),
    ...SKILL_LEVELS,
].filter(n => n.doom !== n.freedoom);
/* a Freedoom name that is also one of Doom's (a Clip is Freedoom's "Bullets") tells nothing */
const DOOMS = new Set(
    [...RENAMED, ...Object.values(AMMO_NAMES), BACKPACK_NAME].map(n => n.doom),
);
const FREEDOOM_ONLY = RENAMED.map(n => n.freedoom).filter(name => !DOOMS.has(name));
/* doomNamesIn knows the pickups, weapons and ammo; the skills and key forms are the manual's own */
const DOOM_ONLY_HERE = [...Object.values(KEY_FORMS), ...SKILL_LEVELS].map(n => n.doom);

/* the entries whose text names something renamed, or speaks of one game: each game has its own */
const PER_GAME: Readonly<Record<GameNames, string[]>> = {
    doom: [
        'backstory_other_games',
        'how_skills',
        'how_keys',
        'how_weapons',
        'how_ammo',
        'how_health',
        'how_powerups',
    ],
    freedoom: [
        'backstory_freedoom',
        'how_skills_freedoom',
        'how_keys_freedoom',
        'how_weapons_freedoom',
        'how_ammo_freedoom',
        'how_health_freedoom',
        'how_powerups_freedoom',
    ],
};
const allIds = DOOM_MANUAL.flatMap(s => s.entries.map(e => e.id));

/* the manual as Ref draws it in this state; null with no state read */
const drawnIn = (state: GameState | null) => {
    const ctx = createEvaluationContext(catalogue, state ?? decodeDoomSnapshot(rawSnapshot()));
    return referenceNow(catalogue.reference, state, ctx);
};
/* what the decoder sends in a level, on the title and in an attract demo */
const statesOf = (names: GameNames): GameState[] =>
    [{}, { gamestate: O.gamestate.demoscreen }, { demoPlayback: 1 }].map(over =>
        decodeDoomSnapshot(rawSnapshot({ names, ...over })),
    );
/* what a player of this game reads: every drawn string but the ids and gates */
const readIn = (names: GameNames): string =>
    drawnIn(decodeDoomSnapshot(rawSnapshot({ names })))
        .flatMap(s => [
            s.title,
            s.intro ?? '',
            ...s.entries.flatMap(({ title, summary, rows, notes }) =>
                stringsOf([title, summary, rows, notes]),
            ),
        ])
        .join('\n');
/* an entry's id in this game */
const idFor = (id: string, names: GameNames) => (names === 'doom' ? id : `${id}_freedoom`);

describe('the Doom manual (Ref)', () => {
    it('DOOMREF-01: Ref reads Backstory, How to Play, then the Monsters the WADs build', () => {
        const refIds = [...catalogue.reference.map(s => s.id), catalogue.actorNotes?.reference?.id];
        expect(refIds).toEqual(['backstory', 'how_to_play', 'monsters']);
        expect(catalogue.reference.map(s => s.title)).toEqual(['Backstory', 'How to Play']);
        expect(DOOM_MANUAL.map(s => s.entries.map(e => e.id))).toEqual([
            [
                'backstory_start',
                'backstory_gates',
                'backstory_deimos',
                'backstory_you',
                'backstory_uac',
                'backstory_other_games',
                'backstory_freedoom',
            ],
            [
                'how_new_game',
                'how_skills',
                'how_skills_freedoom',
                'how_controls',
                'how_doors',
                'how_keys',
                'how_keys_freedoom',
                'how_weapons',
                'how_weapons_freedoom',
                'how_ammo',
                'how_ammo_freedoom',
                'how_health',
                'how_health_freedoom',
                'how_powerups',
                'how_powerups_freedoom',
                'how_dangers',
                'how_secrets',
                'how_exit',
                'how_dying',
            ],
        ]);
        for (const s of DOOM_MANUAL)
            for (const e of s.entries)
                expect(
                    (e.summary?.length ?? 0) > 0 || (e.rows?.length ?? 0) > 0 || (e.notes?.length ?? 0) > 0,
                    `${e.id} draws nothing but its title`,
                ).toBe(true);
        /* a summary is the one line drawn beside the entry's picture: a long one wraps under it,
         * and the core's demo check found the picture beside the summary, not the title */
        const long = DOOM_MANUAL.flatMap(s => s.entries).filter(e => (e.summary?.length ?? 0) > SUMMARY_MAX_CHARS);
        expect(long.map(e => e.id)).toEqual([]);
    });

    it('DOOMREF-02: there is no Story So Far, and every entry of the player’s game shows from the start', () => {
        expect(DOOM_MANUAL.map(s => s.id)).not.toContain('story_so_far');
        /* no gate but whose game it is (DOOMREF-04), and no done, item or place, which would give an entry a found state */
        const drawnOnly = new Set(['id', 'title', 'summary', 'rows', 'notes', 'when']);
        for (const e of DOOM_MANUAL.flatMap(s => s.entries))
            expect(Object.keys(e).filter(k => !drawnOnly.has(k)), e.id).toEqual([]);
    });

    it('DOOMREF-02: nothing in the manual tells where an episode ends', () => {
        /* each entry read whole, so a row's "it" carries its title's place ("Deimos": "you reach it") */
        const text = [
            ...DOOM_MANUAL.flatMap(s => [s.title, s.intro ?? '']),
            ...DOOM_MANUAL.flatMap(s => s.entries.map(e => stringsOf(e).join(' '))),
            ...ON_SCREEN_CALLOUTS.map(c => `${c.label} ${c.text}`),
        ];
        for (const [turn, pattern] of TURNS) expect(text.filter(t => pattern.test(t)), turn).toEqual([]);
    });

    it('DOOMREF-02: the turn stems catch an ending told in other words', () => {
        const told = [
            'You take the gate across to Deimos.',
            'From the second moon you climb down into what lies below it.',
            'Back on Earth, the demons have got there first.',
            'The spider-machine behind the attack goes down at last.',
            'The two brutes at the gate are destroyed.',
            'The gate takes you across to the other moon.',
            'The thing that leads them dies at last.',
            'You find Daisy, your pet rabbit, on a stake.',
            'A door opens on the way back to your own world.',
        ];
        for (const line of told) expect(TURNS.some(([, p]) => p.test(line)), line).toBe(true);
    });

    it('DOOMREF-02: the manual names no monster, by any word of its name in either game', () => {
        /* the list reaches both games' names and the bosses, by every word */
        expect(MONSTER_WORDS).toEqual(
            expect.arrayContaining(['zombieman', 'baron', 'cyberdemon', 'spider', 'mastermind', 'tripod', 'technospider', 'imp']),
        );
        const text = manualText().join('\n');
        expect(MONSTER_WORDS.filter(w => namesWord(text, w))).toEqual([]);
        /* a plural and a hyphened word count */
        expect(MONSTER_WORDS.filter(w => namesWord('Imps wait, and a spider-like thing.', w))).toEqual(['imp', 'spider']);
    });

    it('DOOMREF-02: the README’s Limitations say there is no Story So Far', () => {
        const readme = fs.readFileSync(path.join(here, 'README.md'), 'utf8');
        const [from, to] = [readme.indexOf('## Limitations'), readme.indexOf('## Verification')];
        expect(from).toBeGreaterThan(-1);
        expect(to).toBeGreaterThan(from);
        const limitations = readme.slice(from, to);
        expect(limitations).toMatch(/Ref has no Story So Far: the pack reads no save, only the level being played/);
    });

    it('DOOMREF-03: the Backstory says it is the first Doom’s, that Freedoom tells none, and leaves the later games out', () => {
        expect(sectionById('backstory').intro).toMatch(/^How the first Doom begins/);
        const other = textOf('backstory', 'backstory_other_games');
        expect(textOf('backstory', 'backstory_freedoom')).toMatch(/Freedoom’s levels come with no story: this one is Doom’s/);
        for (const game of ['Doom II', 'Final Doom', 'the add-ons’']) expect(other).toContain(game);
        expect(other).toMatch(/leaves their setups out/);
        expect(textOf('backstory', 'backstory_start')).toMatch(/Phobos/);
    });

    it.each(GAME_NAMES)('DOOMREF-04: a %s game draws its own entries and not the other’s', names => {
        const others = new Set(GAME_NAMES.filter(n => n !== names).flatMap(n => PER_GAME[n]));
        const own = allIds.filter(id => !others.has(id));
        expect(own.length).toBe(allIds.length - others.size);
        for (const state of statesOf(names))
            expect(drawnIn(state).flatMap(s => s.entries.map(e => e.id)), state.phase).toEqual(own);
    });

    it('DOOMREF-04: with no state read every entry is drawn, no two with one id or one title', () => {
        expect(drawnIn(null).flatMap(s => s.entries.map(e => e.id))).toEqual(allIds);
        expect(new Set(allIds).size).toBe(allIds.length);
        const entries = DOOM_MANUAL.flatMap(s => s.entries);
        expect(new Set(entries.map(e => e.title)).size).toBe(entries.length);
        /* and each How to Play entry of one game says whose it is */
        for (const names of GAME_NAMES)
            for (const id of PER_GAME[names].filter(i => i.startsWith('how_')))
                expect(entryById('how_to_play', id).title).toMatch(new RegExp(` in ${GAME_TITLES[names]}$`));
    });

    it('DOOMREF-04: an entry is gated only on whose names the game uses, which every state carries', () => {
        const declared = (catalogue.variants ?? []).map(v => v.id);
        /* the titles say the game as the catalogue labels it */
        expect(Object.fromEntries((catalogue.variants ?? []).map(v => [v.id, v.label]))).toEqual(GAME_TITLES);
        const gates = DOOM_MANUAL.flatMap(s => [s, ...s.entries]).flatMap(x => (x.when ? [x.when] : []));
        expect(gates).toHaveLength(PER_GAME.doom.length + PER_GAME.freedoom.length);
        for (const gate of gates) expect(declared.map(variant => ({ variant }))).toContainEqual(gate);
        for (const names of GAME_NAMES)
            for (const state of statesOf(names)) expect(state.variant, state.phase).toBe(names);
    });

    it('DOOMREF-04: neither game’s manual uses the other’s name for anything', () => {
        const [doom, freedoom] = [readIn('doom'), readIn('freedoom')];
        expect(FREEDOOM_ONLY.filter(name => namesWord(doom, name))).toEqual([]);
        expect(doomNamesIn(freedoom)).toEqual([]);
        expect(DOOM_ONLY_HERE.filter(name => namesWord(freedoom, name))).toEqual([]);
        /* each check catches the other game's text */
        expect(FREEDOOM_ONLY.filter(name => namesWord(freedoom, name))).toContain('Handgun');
        expect(doomNamesIn(doom)).toContain('Pistol');
        expect(DOOM_ONLY_HERE.filter(name => namesWord(doom, name))).toEqual(DOOM_ONLY_HERE);
        /* a plural counts as the name */
        expect(namesWord('Grab Stimpacks and Keycards.', 'Stimpack') && namesWord('Keycards', 'Keycard')).toBe(true);
    });

    it('DOOMREF-04: How to Play names every weapon, ammo kind, key form and the skills as each game does', () => {
        for (const names of GAME_NAMES) {
            const how = readIn(names);
            for (const n of [
                ...Object.values(WEAPON_NAMES),
                ...Object.values(AMMO_NAMES),
                ...Object.values(KEY_FORMS),
                BACKPACK_NAME,
            ])
                expect(how, `${names}: ${n.doom}`).toContain(n[names]);
            expect([...rowsOf('how_to_play', idFor('how_skills', names)).values()]).toEqual(
                SKILL_LEVELS.map(n => n[names]),
            );
        }
        /* the key forms are names.ts's keys with their colour taken off */
        const forms = new Set(
            Object.values(KEY_NAMES).map(k => JSON.stringify({ doom: k.doom.split(' ').slice(1).join(' '), freedoom: k.freedoom.split(' ').slice(1).join(' ') })),
        );
        expect(forms).toEqual(new Set(Object.values(KEY_FORMS).map(f => JSON.stringify(f))));
        expect(SKILL_LEVELS.map(s => s.doom)).toEqual([
            "I'm Too Young To Die",
            'Hey, Not Too Rough',
            'Hurt Me Plenty',
            'Ultra-Violence',
            'Nightmare!',
        ]);
        expect(SKILL_LEVELS.map(s => s.freedoom)).toEqual([
            'Please Don’t Kill Me!',
            'Will This Hurt?',
            'Bring On The Pain',
            'Extreme Carnage',
            'MAYHEM!',
        ]);
    });

    it('DOOMREF-05: Controls gives only the keys the 1993 release and dsda-doom 0.30.1 share, each its act', () => {
        const acts: ReadonlyArray<[string, RegExp]> = [
            ['Space', /^Use: open a door, press a switch, call a lift\.$/],
            ['Right Ctrl or left mouse button', /^Fire; hold it down to keep firing\.$/],
            ['1 to 7', /^Pick the weapon in that slot\.$/],
            ['Tab', /^The automap/],
            ['F2 and F3', /^Save and load\.$/],
            ['F6 and F9', /^Quicksave and quickload\.$/],
        ];
        const rows = rowsOf('how_to_play', 'how_controls');
        expect([...rows.keys()]).toEqual(acts.map(([label]) => label));
        for (const [label, act] of acts) expect(rows.get(label), label).toMatch(act);
        const notes = textOf('how_to_play', 'how_controls');
        expect(notes).toMatch(/F to follow you .*M to mark the spot, C to clear the marks, G for a grid, \+ and - to zoom/);
        /* the movement keys differ between the two, so none is given */
        expect(notes).toMatch(/Moving and turning differ/);
    });

    it.each(GAME_NAMES)('DOOMREF-05: Weapons are slots 1 to 7, each with the ammo it takes (%s)', game => {
        const rows = rowsOf('how_to_play', idFor('how_weapons', game));
        const slot = (n: string) => rows.get(n) ?? '';
        expect([...rows.keys()]).toEqual(['1', '2', '3', '4', '5', '6', '7']);
        const W = WEAPON_NAMES;
        const A = AMMO_NAMES;
        const holds: ReadonlyArray<[string, Named[], string]> = [
            ['1', [W.fist, W.chainsaw], 'No ammo'],
            ['2', [W.pistol], A.bullets[game]],
            ['3', [W.shotgun, W.super_shotgun], A.shells[game]],
            ['4', [W.chaingun], A.bullets[game]],
            ['5', [W.rocket_launcher], A.rockets[game]],
            ['6', [W.plasma_rifle], A.cells[game]],
            ['7', [W.bfg9000], A.cells[game]],
        ];
        for (const [n, weapons, ammo] of holds) {
            for (const w of weapons) expect(slot(n), `${n}: ${w.doom}`).toContain(w[game]);
            expect(slot(n).endsWith(`${ammo}.`), `${n}'s ammo`).toBe(true);
        }
        expect(slot('3')).toMatch(
            { doom: /from Doom II the Super/, freedoom: /from Phase 2 the Double-barrelled/ }[game],
        );
    });

    it.each(GAME_NAMES)('DOOMREF-05: Health and armour, and the power-ups, give each pickup its amount or time (%s)', game => {
        const name = (type: number) => {
            const n = PICKUP_NAMES.get(type);
            if (!n) throw new Error(`no pickup ${type}`);
            return n[game];
        };
        const health = rowsOf('how_to_play', idFor('how_health', game));
        const amounts: ReadonlyArray<[number, RegExp]> = [
            [2011, /^\+10% health, to at most 100%/],
            [2012, /^\+25% health, to at most 100%/],
            [2014, /^\+1% health, to at most 200%/],
            [2013, /^\+100% health, to at most 200%/],
            [2018, /^Armour up to 100%/],
            [2019, /^Armour up to 200%/],
            [2015, /^\+1% armour, to at most 200%/],
            [
                83,
                {
                    doom: /^Health and armour both to 200%; new in Doom II\.$/,
                    freedoom: /^Health and armour both to 200%; new in Phase 2\.$/,
                }[game],
            ],
            [2023, /^A far heavier punch until the level ends, and health raised to 100%/],
        ];
        expect([...health.keys()]).toEqual(amounts.map(([t]) => name(t)));
        for (const [t, amount] of amounts) expect(health.get(name(t)), name(t)).toMatch(amount);
        const powerups = rowsOf('how_to_play', idFor('how_powerups', game));
        const times: ReadonlyArray<[number, RegExp]> = [
            [2025, /^1 minute: harmful floors/],
            [2024, /^1 minute: enemies find you hard to hit/],
            [2022, /^30 seconds: nothing can hurt you/],
            [2045, /^2 minutes: dark places look lit/],
            [2026, /^This level: the automap shows all of it/],
        ];
        expect([...powerups.keys()]).toEqual(times.map(([t]) => name(t)));
        for (const [t, time] of times) expect(powerups.get(name(t)), name(t)).toMatch(time);
    });

    it('DOOMREF-05: How to Play tells the rules a level runs by', () => {
        expect(textOf('how_to_play', 'how_new_game')).toMatch(/asks for the episode, if there are several, then skill/);
        for (const id of ['how_skills', 'how_skills_freedoom'])
            expect(textOf('how_to_play', id)).toMatch(/Default: 3\./);
        for (const id of ['how_keys', 'how_keys_freedoom']) {
            expect(textOf('how_to_play', id)).toMatch(/either one/);
            expect(textOf('how_to_play', id)).toMatch(/Keys stay in the level they were found in/);
        }
        expect(textOf('how_to_play', 'how_exit')).toMatch(/kills, items and secrets, then your time beside par/);
        expect(textOf('how_to_play', 'how_dying')).toMatch(/no lives/i);
        expect(textOf('how_to_play', 'how_dying')).toMatch(/a death restarts the level/);
        expect(rowsOf('how_to_play', 'how_dangers').get('Infighting')).toMatch(/unless the hit is a thrown shot, a fireball say, from one of its own kind/);
    });
});
