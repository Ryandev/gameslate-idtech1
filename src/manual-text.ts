/*
 * The Ref manual's text (manual.ts lays it out), in our own words from a fact list, each fact
 * held by two sources that agree (the commit names them). Names of things only; no game text.
 *
 * Every weapon, ammo and pickup is named from names.ts, as Doom names it and, where Freedoom
 * renames it, with Freedoom's name after it, so the text holds in either game (DOOMREF-04).
 * The keys are those the 1993 release and dsda-doom 0.30.1's own defaults share (DOOMREF-05).
 */
import { guardNotNull, type ReferenceEntry } from '@gameslate/sdk';
import { DOOM_SKILL_LABELS, DOOM_SKILLS } from './decode.js';
import { AMMO_NAMES, BACKPACK_NAME, PICKUP_NAMES, WEAPON_NAMES, type Named } from './names.js';

/** An entry as written here; manual.ts gives it its section's id prefix. */
export type DoomManualEntry = Readonly<Pick<ReferenceEntry, 'id' | 'title' | 'summary' | 'rows' | 'notes'>>;

/** A thing as both games name it: Doom's name, then Freedoom's where it differs. */
export const bothNames = (n: Named): string =>
    n.doom === n.freedoom ? n.doom : `${n.doom} (Freedoom: ${n.freedoom})`;

/* a pickup by its THINGS type; names.ts lists every one the manual names */
function pickup(type: number): string {
    const named = PICKUP_NAMES.get(type);
    guardNotNull(named, `names.ts names no pickup of type ${type}`);
    return bothNames(named);
}

type DoomSkill = (typeof DOOM_SKILLS)[number];

/* Freedoom's own name for each skill level, by Doom's id for it (decode.ts), as its manual spells
 * them less the full stops two of them end on */
const FREEDOOM_SKILLS: Readonly<Record<DoomSkill, string>> = {
    itytd: 'Please Don’t Kill Me!',
    hntr: 'Will This Hurt?',
    hmp: 'Bring On The Pain',
    uv: 'Extreme Carnage',
    nm: 'MAYHEM!',
};

/** The skill levels in the order New Game lists them, as each game names them. */
export const SKILL_NAMES: readonly Named[] = DOOM_SKILLS.map(s => ({
    doom: DOOM_SKILL_LABELS[s],
    freedoom: FREEDOOM_SKILLS[s],
}));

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
        title: 'Freedoom and the later games',
        summary: 'Freedoom’s levels come with no story.',
        notes: [
            'Doom II and Final Doom each open where an earlier game finishes, so this tab leaves their setups out, and the add-ons’ with them.',
        ],
    },
];

const W = WEAPON_NAMES;
const A = AMMO_NAMES;

/** How to Play, in the order a new player meets it. */
export const DOOM_HOW_TO_PLAY: readonly DoomManualEntry[] = [
    {
        id: 'new_game',
        title: 'Starting a game',
        summary: 'On the New Game menu, an episode comes before the skill.',
        rows: SKILL_NAMES.map((n, i) => ({
            label: String(i + 1),
            detail: bothNames(n),
        })),
        notes: [
            'Doom’s episodes run eight levels each, and on a few levels a hidden second exit takes you to a secret one.',
            'Default: 3. The skills differ in how many monsters a level holds.',
            '1 also softens the damage you take. 5 speeds the monsters up and brings the dead back; not for a first run.',
        ],
    },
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
        title: 'Doors, switches and keys',
        rows: [
            { label: 'Doors, switches, lifts', detail: 'Press Use beside one.' },
            { label: 'Teleporter pads', detail: 'Step on one to cross the level.' },
            { label: 'Switch-locked doors', detail: 'A few have no key: a switch elsewhere works them.' },
        ],
        notes: [
            `A door marked blue, yellow or red needs that colour’s key: a ${bothNames(KEY_FORMS.card)} or a ${bothNames(KEY_FORMS.skull)}, either one.`,
            'Keys stay in the level they were found in. On the Map, a key’s card lists the doors it opens.',
        ],
    },
    {
        id: 'weapons',
        title: 'Weapons',
        summary: 'Walk over a weapon to take it. Each slot has its number key.',
        rows: [
            { label: '1', detail: `${bothNames(W.fist)}, or the ${bothNames(W.chainsaw)}. No ammo.` },
            { label: '2', detail: `${bothNames(W.pistol)}, the starting gun. ${bothNames(A.bullets)}.` },
            {
                label: '3',
                detail: `${bothNames(W.shotgun)}, and from ${bothNames(DOOM_II)} the ${bothNames(W.super_shotgun)}. ${bothNames(A.shells)}.`,
            },
            { label: '4', detail: `${bothNames(W.chaingun)}. ${bothNames(A.bullets)}.` },
            { label: '5', detail: `${bothNames(W.rocket_launcher)}. ${bothNames(A.rockets)}.` },
            { label: '6', detail: `${bothNames(W.plasma_rifle)}. ${bothNames(A.cells)}.` },
            { label: '7', detail: `${bothNames(W.bfg9000)}. ${bothNames(A.cells)}.` },
        ],
    },
    {
        id: 'ammo',
        title: 'Ammo',
        summary: 'Four kinds, each counted against the most you can carry.',
        notes: [
            `${bothNames(A.bullets)}, ${bothNames(A.shells)}, ${bothNames(A.rockets)} and ${bothNames(A.cells)}, all on the status bar.`,
            'Each comes in a small and a large pickup, and enemies with guns drop some.',
            `The ${bothNames(BACKPACK_NAME)} doubles how much you can carry and holds a little of every kind.`,
        ],
    },
    {
        id: 'health',
        title: 'Health and armour',
        summary: 'A new game gives you 100% health and no armour.',
        rows: [
            { label: pickup(2011), detail: '+10% health, to at most 100%.' },
            { label: pickup(2012), detail: '+25% health, to at most 100%.' },
            { label: pickup(2014), detail: '+1% health, to at most 200%.' },
            { label: pickup(2013), detail: '+100% health, to at most 200%.' },
            { label: pickup(2018), detail: 'Armour up to 100%.' },
            { label: pickup(2019), detail: 'Armour up to 200%.' },
            { label: pickup(2015), detail: '+1% armour, to at most 200%.' },
            { label: pickup(83), detail: `Health and armour both to 200%; new in ${bothNames(DOOM_II)}.` },
            { label: pickup(2023), detail: 'A far heavier punch until the level ends, and health raised to 100%.' },
        ],
        notes: ['At 0% health you die.', 'Armour absorbs part of every hit, and is used up as it does.'],
    },
    {
        id: 'powerups',
        title: 'Power-ups',
        rows: [
            { label: pickup(2025), detail: '1 minute: harmful floors don’t hurt you.' },
            { label: pickup(2024), detail: '1 minute: enemies find you hard to hit.' },
            { label: pickup(2022), detail: '30 seconds: nothing can hurt you.' },
            { label: pickup(2045), detail: '2 minutes: dark places look lit.' },
            { label: pickup(2026), detail: 'This level: the automap shows all of it, rooms not yet visited included.' },
        ],
    },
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
