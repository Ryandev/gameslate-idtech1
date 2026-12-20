import type { Catalogue, CatalogueChip, CatalogueCounter, CatalogueItem } from '@gameslate/sdk';
import { ATTRACT_DEMO_FLAG, TITLE_LOCATION_ID } from './campaigns.js';
import { EMPTY_CATALOGUE } from './empty-catalogue.js';
import { KEY_COLOURS, keyLyingFlag } from './guide-flags.js';
import { BESTIARY_NOTES_FILE } from './monsters.js';

/*
 * Doom / Doom II via dsda-doom. Item ids match decode.ts (key cards in card_t order, weapons in
 * weapontype_t order). Maps and their pins come from the player's own WAD (tools/extract.ts).
 */
/* Doom has a keycard and a skull key per colour (either opens that colour's doors). Each item
 * and ammo card names its pickup's picture (icons.ts, built from the player's IWAD); the short
 * names stand in only where none is built (the Fist, and the Super Shotgun without Doom II). */
const KEYS: CatalogueItem[] = [
    {
        id: 'blue_keycard',
        icon: 'blue_keycard',
        label: 'Blue Keycard',
        category: 'key',
        short: 'Blue card',
    },
    {
        id: 'yellow_keycard',
        icon: 'yellow_keycard',
        label: 'Yellow Keycard',
        category: 'key',
        short: 'Yellow card',
    },
    {
        id: 'red_keycard',
        icon: 'red_keycard',
        label: 'Red Keycard',
        category: 'key',
        short: 'Red card',
    },
    {
        id: 'blue_skull',
        icon: 'blue_skull',
        label: 'Blue Skull Key',
        category: 'key',
        short: 'Blue skull',
    },
    {
        id: 'yellow_skull',
        icon: 'yellow_skull',
        label: 'Yellow Skull Key',
        category: 'key',
        short: 'Yellow skull',
    },
    {
        id: 'red_skull',
        icon: 'red_skull',
        label: 'Red Skull Key',
        category: 'key',
        short: 'Red skull',
    },
];

const WEAPONS: CatalogueItem[] = [
    { id: 'fist', label: 'Fist', category: 'weapon', short: 'Fist' },
    { id: 'chainsaw', icon: 'chainsaw', label: 'Chainsaw', category: 'weapon', short: 'Saw' },
    { id: 'pistol', icon: 'pistol', label: 'Pistol', category: 'weapon', short: 'Pistol' },
    { id: 'shotgun', icon: 'shotgun', label: 'Shotgun', category: 'weapon', short: 'Shotgun' },
    {
        id: 'super_shotgun',
        icon: 'super_shotgun',
        label: 'Super Shotgun',
        category: 'weapon',
        short: 'SSG',
    },
    { id: 'chaingun', icon: 'chaingun', label: 'Chaingun', category: 'weapon', short: 'Chaingun' },
    {
        id: 'rocket_launcher',
        icon: 'rocket_launcher',
        label: 'Rocket Launcher',
        category: 'weapon',
        short: 'Rockets',
    },
    {
        id: 'plasma_rifle',
        icon: 'plasma_rifle',
        label: 'Plasma Rifle',
        category: 'weapon',
        short: 'Plasma',
    },
    { id: 'bfg9000', icon: 'bfg9000', label: 'BFG 9000', category: 'weapon', short: 'BFG' },
];

const BACKPACK: CatalogueItem = {
    id: 'backpack',
    icon: 'backpack',
    label: 'Backpack',
    category: 'gear',
};

const COUNTERS: CatalogueCounter[] = [
    /* Doom's own HUD numbers: 100 is 100%, up to 200 with the megasphere */
    { id: 'health', label: 'Health', role: 'health', format: 'percent', max: 100 },
    { id: 'armor', label: 'Armor', role: 'armor', format: 'percent', max: 100 },
    { id: 'kills', label: 'Kills', max: 'killsTotal' },
    { id: 'killsTotal', label: 'Monsters' },
    { id: 'items', label: 'Items', max: 'itemsTotal' },
    { id: 'itemsTotal', label: 'Items in level' },
    { id: 'secrets', label: 'Secrets', max: 'secretsTotal' },
    { id: 'secretsTotal', label: 'Secrets in level' },
    { id: 'secretsLeft', label: 'Secrets left' },
    { id: 'levelSeconds', label: 'Level time (s)' },
    /* ammo is a quantity held against the backpack's capacity, not a count toward a whole (design rule 12) */
    { id: 'bullets', icon: 'bullets', label: 'Bullets', max: 'bulletsMax', amount: true },
    { id: 'bulletsMax', label: 'Bullet capacity' },
    { id: 'shells', icon: 'shells', label: 'Shells', max: 'shellsMax', amount: true },
    { id: 'shellsMax', label: 'Shell capacity' },
    { id: 'rockets', icon: 'rockets', label: 'Rockets', max: 'rocketsMax', amount: true },
    { id: 'rocketsMax', label: 'Rocket capacity' },
    { id: 'cells', icon: 'cells', label: 'Cells', max: 'cellsMax', amount: true },
    { id: 'cellsMax', label: 'Cell capacity' },
];

/* the level guide's questions (DOOM-14): the map's pins answer them (a key's pin links its
 * doors, a door's its key, the exit's names what it needs), and wayfind routes to them */
const KEY_CHIPS: CatalogueChip[] = KEYS.map(k => ({
    id: `use_${k.id}`,
    label: `Which door needs the ${k.label}?`,
    prompt: `I have the ${k.label} in {location}. Which door does it open, and how do I get there from here?`,
    when: { has: k.id },
}));

/* offered while a key of that colour still lies in the level and the player holds neither of its
 * keys */
const FIND_KEY_CHIPS: CatalogueChip[] = KEY_COLOURS.map(colour => ({
    id: `find_${colour}_key`,
    label: `Where is the ${colour} key?`,
    prompt: `Where is the ${colour} key in {location}, and how do I reach it from where I am?`,
    when: {
        all: [
            { flag: keyLyingFlag(colour) },
            { not: { has: `${colour}_keycard` } },
            { not: { has: `${colour}_skull` } },
        ],
    },
}));

/* a demo's level is shown as it plays, but its keys, exit and secrets aren't the player's to
 * find: every question waits for the player's own game (DOOM-03, DOOM-12) */
function onlyInPlayersGame(chip: CatalogueChip): CatalogueChip {
    const notDemo = { not: { flag: ATTRACT_DEMO_FLAG } };
    return { ...chip, when: chip.when ? { all: [chip.when, notDemo] } : notDemo };
}

const CHIPS: CatalogueChip[] = [
    {
        id: 'secrets_left',
        label: 'Secrets left ({counter:secretsLeft})',
        prompt: 'Give me a gentle hint towards one of the {counter:secretsLeft} secrets I have not found in {location}, without spoiling all of them.',
        when: { counter: 'secretsLeft', gte: 1 },
    },
    {
        id: 'find_exit',
        label: 'How do I reach the exit?',
        prompt: 'How do I reach the exit of {location} from where I am, and which keys do I need?',
        when: { not: { at: TITLE_LOCATION_ID } },
    },
    ...FIND_KEY_CHIPS,
    ...KEY_CHIPS,
].map(onlyInPlayersGame);

export const catalogue: Catalogue = {
    ...EMPTY_CATALOGUE,
    items: [...KEYS, ...WEAPONS, BACKPACK],
    counters: COUNTERS,
    flagSets: ['secrets'],
    inventoryLayouts: [
        {
            kind: 'slotGrid',
            id: 'weapons',
            title: 'Weapons',
            columns: 3,
            slots: WEAPONS.map(w => w.id),
        },
        { kind: 'slotGrid', id: 'keys', title: 'Keys', columns: 3, slots: KEYS.map(k => k.id) },
        {
            kind: 'counters',
            id: 'ammo',
            title: 'Ammo',
            counters: ['bullets', 'shells', 'rockets', 'cells'],
        },
        {
            kind: 'counters',
            id: 'level',
            title: 'This level',
            counters: ['kills', 'items', 'secrets'],
        },
    ],
    chips: CHIPS,
    /* Map pin categories (tools/pins.ts tags each pickup); the small stuff starts hidden. */
    pinCategories: [
        /* a secret's card says which one and where (describeSecret's first two sentences); how it
         * opens waits for the player to ask */
        {
            id: 'secrets',
            label: 'Secrets',
            shownByDefault: true,
            icon: 'secret',
            cardSentences: 2,
        },
        { id: 'doors', label: 'Doors', shownByDefault: true, icon: 'door' },
        { id: 'switches', label: 'Switches', shownByDefault: true, icon: 'switch' },
        { id: 'keys', label: 'Keys', shownByDefault: true, icon: 'key' },
        { id: 'weapons', label: 'Weapons', shownByDefault: true, icon: 'weapon' },
        { id: 'powerups', label: 'Power-ups', shownByDefault: true, icon: 'powerup' },
        { id: 'health', label: 'Health', shownByDefault: true, icon: 'health' },
        { id: 'armor', label: 'Armor', shownByDefault: true, icon: 'armor' },
        { id: 'ammo', label: 'Ammo boxes', shownByDefault: true, icon: 'ammo' },
        { id: 'ammo_small', label: 'Single ammo', shownByDefault: false, icon: 'ammo' },
        { id: 'bonuses', label: 'Health & armor bonuses', shownByDefault: false, icon: 'bonus' },
    ],
    /*
     * Ref's Monsters (DOOM-17): every kind the player's levels place, named as their game names
     * it, built from their WADs (tools/bestiary.ts). Doom keeps no record of the monsters met, so
     * no entry has a `seenWhen`: below the Everything spoiler level the list is a count.
     */
    actorNotes: {
        file: BESTIARY_NOTES_FILE,
        reference: {
            id: 'monsters',
            title: 'Monsters',
            intro: "Every kind of monster your levels place, read from your own WADs. The game keeps no record of the ones you've met: the Everything spoiler level names them all.",
        },
    },
};
