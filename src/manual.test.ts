import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { catalogue } from './catalogue.js';
import { DOOM_MANUAL } from './manual.js';
import { bothNames, KEY_FORMS, SKILL_LEVELS } from './manual-text.js';
import { MONSTERS } from './monsters.js';
import {
    AMMO_NAMES,
    BACKPACK_NAME,
    KEY_NAMES,
    PICKUP_NAMES,
    WEAPON_NAMES,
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
const manualText = (): string[] => stringsOf(DOOM_MANUAL);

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

/*
 * Every name a thing goes by that differs between the games: the manual may draw it only as
 * bothNames gives it ("Pistol (Freedoom: Handgun)"). A Freedoom name that is another thing's
 * name in both games (a Clip is Freedoom's "Bullets") is left out of the stray check.
 */
const SAME_IN_BOTH = new Set(
    [...Object.values(WEAPON_NAMES), ...Object.values(AMMO_NAMES), BACKPACK_NAME]
        .filter(n => n.doom === n.freedoom)
        .map(n => n.doom),
);
const RENAMED: Named[] = [
    ...Object.values(WEAPON_NAMES),
    ...Object.values(AMMO_NAMES),
    ...PICKUP_NAMES.values(),
    ...Object.values(KEY_FORMS),
    ...SKILL_LEVELS,
].filter(n => n.doom !== n.freedoom);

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
            ],
            [
                'how_new_game',
                'how_controls',
                'how_doors',
                'how_weapons',
                'how_ammo',
                'how_health',
                'how_powerups',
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

    it('DOOMREF-02: there is no Story So Far, and every entry shows from the start', () => {
        expect(DOOM_MANUAL.map(s => s.id)).not.toContain('story_so_far');
        /* no gate, and no done, item or place, which would give an entry a found state */
        const drawnOnly = new Set(['id', 'title', 'summary', 'rows', 'notes']);
        for (const e of DOOM_MANUAL.flatMap(s => s.entries))
            expect(Object.keys(e).filter(k => !drawnOnly.has(k)), e.id).toEqual([]);
    });

    it('DOOMREF-02: nothing in the manual tells where an episode ends', () => {
        /* each entry read whole, so a row's "it" carries its title's place ("Deimos": "you reach it") */
        const text = [
            ...DOOM_MANUAL.flatMap(s => [s.title, s.intro ?? '']),
            ...DOOM_MANUAL.flatMap(s => s.entries.map(e => stringsOf(e).join(' '))),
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
        expect(other).toMatch(/Freedoom’s levels come with no story/);
        for (const game of ['Doom II', 'Final Doom', 'the add-ons’']) expect(other).toContain(game);
        expect(other).toMatch(/leaves their setups out/);
        expect(textOf('backstory', 'backstory_start')).toMatch(/Phobos/);
    });

    it('DOOMREF-04: every renamed thing is drawn as Doom’s name with Freedoom’s after it, never one alone', () => {
        let text = manualText().join('\n');
        /* the longest first, so "Super Shotgun (…)" goes before "Shotgun (…)" */
        const pairs = [...RENAMED].sort((a, b) => bothNames(b).length - bothNames(a).length);
        for (const n of pairs) text = text.split(bothNames(n)).join('§');
        const stray = RENAMED.flatMap(n => [n.doom, n.freedoom])
            .filter(name => !SAME_IN_BOTH.has(name))
            .filter(name => namesWord(text, name));
        expect(stray).toEqual([]);
        /* a plural counts as the name */
        expect(namesWord('Grab Stimpacks and Keycards.', 'Stimpack') && namesWord('Keycards', 'Keycard')).toBe(true);
    });

    it('DOOMREF-04: How to Play names every weapon, ammo kind, key form and the skills as both games do', () => {
        const how = stringsOf(sectionById('how_to_play')).join('\n');
        for (const n of [...Object.values(WEAPON_NAMES), ...Object.values(AMMO_NAMES), BACKPACK_NAME])
            expect(how, n.doom).toContain(bothNames(n));
        for (const form of Object.values(KEY_FORMS)) expect(how).toContain(bothNames(form));
        /* the key forms are names.ts's keys with their colour taken off */
        const forms = new Set(
            Object.values(KEY_NAMES).map(k => JSON.stringify({ doom: k.doom.split(' ').slice(1).join(' '), freedoom: k.freedoom.split(' ').slice(1).join(' ') })),
        );
        expect(forms).toEqual(new Set(Object.values(KEY_FORMS).map(f => JSON.stringify(f))));
        expect([...rowsOf('how_to_play', 'how_new_game').values()]).toEqual(SKILL_LEVELS.map(bothNames));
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

    it('DOOMREF-05: Weapons are slots 1 to 7, each with the ammo it takes', () => {
        const rows = rowsOf('how_to_play', 'how_weapons');
        const slot = (n: string) => rows.get(n) ?? '';
        expect([...rows.keys()]).toEqual(['1', '2', '3', '4', '5', '6', '7']);
        const W = WEAPON_NAMES;
        const A = AMMO_NAMES;
        const holds: ReadonlyArray<[string, Named[], string]> = [
            ['1', [W.fist, W.chainsaw], 'No ammo'],
            ['2', [W.pistol], bothNames(A.bullets)],
            ['3', [W.shotgun, W.super_shotgun], bothNames(A.shells)],
            ['4', [W.chaingun], bothNames(A.bullets)],
            ['5', [W.rocket_launcher], bothNames(A.rockets)],
            ['6', [W.plasma_rifle], bothNames(A.cells)],
            ['7', [W.bfg9000], bothNames(A.cells)],
        ];
        for (const [n, weapons, ammo] of holds) {
            for (const w of weapons) expect(slot(n), `${n}: ${w.doom}`).toContain(bothNames(w));
            expect(slot(n).endsWith(`${ammo}.`), `${n}'s ammo`).toBe(true);
        }
        expect(slot('3')).toMatch(/from Doom II \(Freedoom: Phase 2\) the Super Shotgun/);
    });

    it('DOOMREF-05: Health and armour, and the power-ups, give each pickup its amount or time', () => {
        const name = (type: number) => {
            const n = PICKUP_NAMES.get(type);
            if (!n) throw new Error(`no pickup ${type}`);
            return bothNames(n);
        };
        const health = rowsOf('how_to_play', 'how_health');
        const amounts: ReadonlyArray<[number, RegExp]> = [
            [2011, /^\+10% health, to at most 100%/],
            [2012, /^\+25% health, to at most 100%/],
            [2014, /^\+1% health, to at most 200%/],
            [2013, /^\+100% health, to at most 200%/],
            [2018, /^Armour up to 100%/],
            [2019, /^Armour up to 200%/],
            [2015, /^\+1% armour, to at most 200%/],
            [83, /^Health and armour both to 200%; new in Doom II \(Freedoom: Phase 2\)/],
            [2023, /^A far heavier punch until the level ends, and health raised to 100%/],
        ];
        expect([...health.keys()]).toEqual(amounts.map(([t]) => name(t)));
        for (const [t, amount] of amounts) expect(health.get(name(t)), name(t)).toMatch(amount);
        const powerups = rowsOf('how_to_play', 'how_powerups');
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
        expect(textOf('how_to_play', 'how_new_game')).toMatch(/an episode comes before the skill/);
        expect(textOf('how_to_play', 'how_new_game')).toMatch(/Default: 3\./);
        expect(textOf('how_to_play', 'how_doors')).toMatch(/either one/);
        expect(textOf('how_to_play', 'how_doors')).toMatch(/Keys stay in the level they were found in/);
        expect(textOf('how_to_play', 'how_exit')).toMatch(/kills, items and secrets, then your time beside par/);
        expect(textOf('how_to_play', 'how_dying')).toMatch(/no lives/i);
        expect(textOf('how_to_play', 'how_dying')).toMatch(/a death restarts the level/);
        expect(rowsOf('how_to_play', 'how_dangers').get('Infighting')).toMatch(/unless the hit is a thrown shot, a fireball say, from one of its own kind/);
    });
});
