/*
 * The Ref manual's text (manual.ts lays it out), in our own words from a fact list, each fact
 * held by two sources that agree (the commit names them). Names of things only; no game text.
 *
 * An entry that names a thing Freedoom renames comes twice, once in each game's own names
 * (names.ts), each drawn only in its own game (`when`); with no game's state read both are drawn,
 * so its title says whose it is (DOOMREF-04).
 * The keys are those the 1993 release and dsda-doom 0.30.1's own defaults share (DOOMREF-05).
 */
import { guardNotNull, type ReferenceEntry } from '@mabelguide/sdk';
import {
    AMMO_NAMES,
    BACKPACK_NAME,
    DOOM_SKILLS,
    GAME_NAMES,
    SKILL_NAMES,
    WEAPON_NAMES,
    type GameNames,
    type Named,
} from './names.js';
import { PICKUP_EFFECTS, pickupNamed as pickup, type NameOf } from './pickup-text.js';

/** An entry as written here; manual.ts gives it its section's id prefix. */
export type DoomManualEntry = Readonly<Pick<ReferenceEntry, 'id' | 'title' | 'summary' | 'rows' | 'notes' | 'when'>>;

/** The game whose names an entry uses, as its title says it: the catalogue's variant labels. */
export const GAME_TITLES: Readonly<Record<GameNames, string>> = { doom: 'Doom', freedoom: 'Freedoom' };

/* one entry per game, in its own names: Doom's keeps the id, Freedoom's is its own */
const inEachGame = (
    id: string,
    title: string,
    body: (nameOf: NameOf) => Pick<DoomManualEntry, 'summary' | 'rows' | 'notes'>,
): DoomManualEntry[] =>
    GAME_NAMES.map(game => ({
        id: game === 'doom' ? id : `${id}_${game}`,
        title: `${title} in ${GAME_TITLES[game]}`,
        when: { variant: game },
        ...body(n => n[game]),
    }));

/* a health, armour or power-up pickup's row: its name, and what its card on the Map says */
const effectRow = (nameOf: NameOf, type: number) => {
    const detail = PICKUP_EFFECTS.get(type);
    guardNotNull(detail, `pickup-text.ts says nothing of type ${type}`);
    return { label: nameOf(pickup(type)), detail };
};

/** The skill levels in the order New Game lists them, as each game names them. */
export const SKILL_LEVELS: readonly Named[] = DOOM_SKILLS.map(s => SKILL_NAMES[s]);

/** The game Doom II's weapons and items arrive with, in each game. */
const DOOM_II: Named = { doom: 'Doom II', freedoom: 'Phase 2' };

/** The two forms a key of each colour takes, as each game names them (names.ts names each key). */
export const KEY_FORMS = {
    card: { doom: 'Keycard', freedoom: 'Passcard' },
    skull: { doom: 'Skull Key', freedoom: 'Skeleton Key' },
} as const satisfies Record<string, Named>;

/** Shown from the start: the first Doom's setup, up to the first step inside, and no further. */
export const DOOM_BACKSTORY: readonly DoomManualEntry[] = [
    {
        id: 'start',
        title: 'Phobos, where you start',
        summary: 'One of the two moons of Mars, where you begin alone.',
        rows: [
            { label: 'Where', detail: 'The door of a UAC base.' },
            { label: 'In hand', detail: 'A sidearm and your fists.' },
            { label: 'Your squad', detail: 'Somewhere inside, no longer answering the radio.' },
        ],
    },
    {
        id: 'gates',
        title: 'The gates',
        summary: 'A classified teleport link between the two moons.',
        rows: [
            { label: 'Run by', detail: 'The armed forces.' },
            { label: 'Those sent through', detail: 'Driven mad, or never seen again.' },
        ],
    },
    {
        id: 'deimos',
        title: 'Deimos',
        rows: [
            { label: 'Contact', detail: 'None.' },
            { label: 'Where it was', detail: 'Missing. The moon itself can no longer be seen.' },
        ],
    },
    {
        id: 'you',
        title: 'You',
        rows: [
            { label: 'Record', detail: 'Struck a commanding officer.' },
            { label: 'Why', detail: 'He had told troops to shoot unarmed people.' },
            { label: 'Posting', detail: 'Mars, as punishment.' },
            { label: 'Rank', detail: 'Space marine.' },
        ],
    },
    {
        id: 'uac',
        title: 'The UAC',
        rows: [
            { label: 'Business', detail: 'Waste plants on Mars, Phobos and Deimos.' },
            { label: 'Tenant', detail: 'The military, for secret research.' },
            { label: 'In full', detail: 'Union Aerospace Corporation.' },
        ],
    },
    {
        id: 'other_games',
        title: 'The later games',
        when: { variant: 'doom' },
        notes: [
            'Doom II and Final Doom each open where an earlier game finishes, so this tab leaves their setups out, and the add-ons’ with them.',
        ],
    },
    {
        id: 'freedoom',
        title: 'Freedoom',
        summary: 'Freedoom’s levels come with no story: this one is Doom’s.',
        when: { variant: 'freedoom' },
    },
];

const W = WEAPON_NAMES;
const A = AMMO_NAMES;

/** How to Play, in the order a new player meets it. */
export const DOOM_HOW_TO_PLAY: readonly DoomManualEntry[] = [
    {
        id: 'new_game',
        title: 'Starting a game',
        summary: 'New Game asks for the episode, if there are several, then skill.',
        notes: [
            'Doom’s episodes run eight levels each, and on a few levels a hidden second exit takes you to a secret one.',
        ],
    },
    ...inEachGame('skills', 'Skill levels', nameOf => ({
        rows: SKILL_LEVELS.map((n, i) => ({ label: String(i + 1), detail: nameOf(n) })),
        notes: [
            'Default: 3. The skills differ in how many monsters a level holds.',
            '1 also softens the damage you take. 5 speeds the monsters up and brings the dead back; not for a first run.',
        ],
    })),
    {
        id: 'controls',
        title: 'Controls',
        rows: [
            { label: 'Space', detail: 'Use: open a door, press a switch, call a lift.' },
            { label: 'Right Ctrl or left mouse button', detail: 'Fire; hold it down to keep firing.' },
            { label: '1 to 7', detail: 'Pick the weapon in that slot.' },
            { label: 'Tab', detail: 'The automap, on or off.' },
            { label: 'F2 and F3', detail: 'Save and load.' },
            { label: 'F6 and F9', detail: 'Quicksave and quickload.' },
        ],
        notes: [
            'On the automap: F to follow you or let the view roam, M to mark the spot, C to clear the marks, G for a grid, + and - to zoom.',
            'Moving and turning differ: the 1993 release used the arrow keys, dsda-doom a set of its own. Look them up, or change any key, in dsda-doom’s options.',
        ],
    },
    {
        id: 'doors',
        title: 'Doors and switches',
        rows: [
            { label: 'Doors, switches, lifts', detail: 'Press Use beside one.' },
            { label: 'Teleporter pads', detail: 'Step on one to cross the level.' },
            { label: 'Switch-locked doors', detail: 'A few have no key: a switch elsewhere works them.' },
        ],
    },
    ...inEachGame('keys', 'Keys', nameOf => ({
        summary: 'A door marked blue, yellow or red needs that colour’s key.',
        notes: [
            `A ${nameOf(KEY_FORMS.card)} or a ${nameOf(KEY_FORMS.skull)}, either one.`,
            'Keys stay in the level they were found in. On the Map, a key’s card lists the doors it opens.',
        ],
    })),
    ...inEachGame('weapons', 'Weapons', nameOf => ({
        summary: 'Walk over a weapon to take it. Each slot has its number key.',
        rows: [
            { label: '1', detail: `${nameOf(W.fist)}, or the ${nameOf(W.chainsaw)}. No ammo.` },
            { label: '2', detail: `${nameOf(W.pistol)}, the starting gun. ${nameOf(A.bullets)}.` },
            {
                label: '3',
                detail: `${nameOf(W.shotgun)}, and from ${nameOf(DOOM_II)} the ${nameOf(W.super_shotgun)}. ${nameOf(A.shells)}.`,
            },
            { label: '4', detail: `${nameOf(W.chaingun)}. ${nameOf(A.bullets)}.` },
            { label: '5', detail: `${nameOf(W.rocket_launcher)}. ${nameOf(A.rockets)}.` },
            { label: '6', detail: `${nameOf(W.plasma_rifle)}. ${nameOf(A.cells)}.` },
            { label: '7', detail: `${nameOf(W.bfg9000)}. ${nameOf(A.cells)}.` },
        ],
    })),
    ...inEachGame('ammo', 'Ammo', nameOf => ({
        summary: 'Four kinds, each counted against the most you can carry.',
        notes: [
            `${nameOf(A.bullets)}, ${nameOf(A.shells)}, ${nameOf(A.rockets)} and ${nameOf(A.cells)}, all on the status bar.`,
            'Each comes in a small and a large pickup, and enemies with guns drop some.',
            `The ${nameOf(BACKPACK_NAME)} doubles how much you can carry and holds a little of every kind.`,
        ],
    })),
    ...inEachGame('health', 'Health and armour', nameOf => ({
        summary: 'A new game gives you 100% health and no armour.',
        rows: [
            ...[2011, 2012, 2014, 2013, 2018, 2019, 2015].map(type => effectRow(nameOf, type)),
            {
                label: nameOf(pickup(83)),
                detail: `${effectRow(nameOf, 83).detail.slice(0, -1)}; new in ${nameOf(DOOM_II)}.`,
            },
            effectRow(nameOf, 2023),
        ],
        notes: ['At 0% health you die.', 'Armour absorbs part of every hit, and is used up as it does.'],
    })),
    ...inEachGame('powerups', 'Power-ups', nameOf => ({
        rows: [2025, 2024, 2022, 2045, 2026].map(type => effectRow(nameOf, type)),
    })),
    {
        id: 'dangers',
        title: 'Dangers and fighting',
        rows: [
            { label: 'Crushers', detail: 'Ceilings that drop onto whatever stands below.' },
            { label: 'Harmful floors', detail: 'Lava, slime and waste: damage for as long as you’re on them.' },
            { label: 'Barrels', detail: 'Blow up when shot; the blast catches everyone close, you too.' },
            { label: 'Aiming', detail: 'Flat: the game raises or drops your shot onto a target in view.' },
            { label: 'Infighting', detail: 'A stray hit starts it, unless the hit is a thrown shot, a fireball say, from one of its own kind.' },
        ],
    },
    {
        id: 'secrets',
        title: 'Secrets',
        summary: 'Each hidden room found raises the level’s Secrets ratio.',
        notes: [
            'Ways in include walls that open with Use.',
            'Missions lists each level’s secrets, and the Map pins them.',
        ],
    },
    {
        id: 'exit',
        title: 'Finishing a level',
        summary: 'Each level ends at a switch in its exit room.',
        notes: ['A tally follows: the percent of kills, items and secrets, then your time beside par.'],
    },
    {
        id: 'dying',
        title: 'Dying and saving',
        summary: 'No lives to lose: a death restarts the level, its monsters back.',
        notes: [
            'You restart holding only the starting gun and its ammo.',
            'Saving works anywhere in a level, and a save loads in place of the restart.',
        ],
    },
];
