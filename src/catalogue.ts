import type {
    Catalogue,
    CatalogueChip,
    CatalogueCounter,
    CatalogueItem,
    CatalogueSlot,
} from '@mabelguide/sdk';
import { guard } from '@mabelguide/sdk';
import { ATTRACT_DEMO_FLAG, TITLE_LOCATION_ID } from './campaigns.js';
import { DOOM_KEY_IDS, type DoomKeyId, type DoomWeaponId } from './decode.js';
import { EMPTY_CATALOGUE } from './empty-catalogue.js';
import { KEY_COLOURS, keyLyingFlag } from './guide-flags.js';
import { itemGuideOf } from './item-guide.js';
import { DOOM_MANUAL, DOOM_MANUAL_PAGES } from './manual.js';
import { BESTIARY_NOTES_FILE, MONSTER_FILTERS, MONSTERS_SECTION_ID } from './monsters.js';
import {
    AMMO_NAMES,
    BACKPACK_NAME,
    GAME_NAMES,
    idIn,
    KEY_NAMES,
    keyIdsOfColour,
    WEAPON_NAMES,
    type Named,
} from './names.js';

/*
 * Doom / Doom II via dsda-doom. Item ids match decode.ts (key cards in card_t order, weapons in
 * weapontype_t order). Maps and their pins come from the player's own WAD (tools/extract.ts).
 *
 * Every key, weapon and ammo is named as the game being played names it (names.ts, DOOM-18): the
 * decoder reports the IWAD's names as `state.variant`, and a thing Freedoom names differently is
 * its own item (`freedoom_pistol`, "Handgun"), whose slot shows only in a Freedoom game, while
 * Doom's shows only in Doom's. The decoder sends the variant in every state, the title's too, so
 * a slot never stands unknown beside its twin.
 */
/* one item per game that names it apart: its id there, its name, its picture (Doom's icon id) */
interface Holdable {
    id: string;
    name: Named;
    icon?: string;
    category: string;
    short: Named;
}

const itemsOf = (t: Holdable): CatalogueItem[] =>
    GAME_NAMES.filter(n => n === 'doom' || t.name.freedoom !== t.name.doom).map(n => ({
        id: idIn(t.id, t.name, n),
        ...(t.icon ? { icon: t.icon } : {}),
        label: t.name[n],
        category: t.category,
        short: t.short[n],
    }));

/* a slot per game that names it apart, each drawn only in its own game */
const slotsOf = (t: Holdable): CatalogueSlot[] =>
    t.name.freedoom === t.name.doom
        ? [t.id]
        : GAME_NAMES.map(n => ({ id: idIn(t.id, t.name, n), when: { variant: n } }));

const short = (doom: string, freedoom: string): Named => ({ doom, freedoom });

/* Doom has a keycard and a skull key per colour (either opens that colour's doors); Freedoom a
 * passcard and a skeleton key. Each item and ammo card names its pickup's picture (icons.ts,
 * built from the player's IWAD); the short names stand in only where none is built (the Fist,
 * and the Super Shotgun without Doom II). */
const KEY_SHORTS: Record<DoomKeyId, Named> = {
    blue_keycard: short('Blue card', 'Blue pass'),
    yellow_keycard: short('Yellow card', 'Yellow pass'),
    red_keycard: short('Red card', 'Red pass'),
    blue_skull: short('Blue skull', 'Blue skeleton'),
    yellow_skull: short('Yellow skull', 'Yellow skeleton'),
    red_skull: short('Red skull', 'Red skeleton'),
};
const KEY_HOLDABLES: Holdable[] = DOOM_KEY_IDS.map(id => ({
    id,
    name: KEY_NAMES[id],
    icon: id,
    category: 'key',
    short: KEY_SHORTS[id],
}));

/* the grid's order: the status bar's arms, the chainsaw beside the fist */
const WEAPON_ORDER: readonly DoomWeaponId[] = [
    'fist',
    'chainsaw',
    'pistol',
    'shotgun',
    'super_shotgun',
    'chaingun',
    'rocket_launcher',
    'plasma_rifle',
    'bfg9000',
];
const WEAPON_SHORTS: Record<DoomWeaponId, Named> = {
    fist: short('Fist', 'Fist'),
    chainsaw: short('Saw', 'Ripsaw'),
    pistol: short('Pistol', 'Handgun'),
    shotgun: short('Shotgun', 'Pump-action'),
    super_shotgun: short('SSG', 'Double-barrel'),
    chaingun: short('Chaingun', 'Minigun'),
    rocket_launcher: short('Rockets', 'Missiles'),
    plasma_rifle: short('Plasma', 'Polaric'),
    bfg9000: short('BFG', 'SKAG'),
};
const WEAPON_HOLDABLES: Holdable[] = WEAPON_ORDER.map(id => ({
    id,
    name: WEAPON_NAMES[id],
    /* the Fist has no pickup, so no picture */
    ...(id === 'fist' ? {} : { icon: id }),
    category: 'weapon',
    short: WEAPON_SHORTS[id],
}));

const BACKPACK: CatalogueItem = {
    id: 'backpack',
    icon: 'backpack',
    label: BACKPACK_NAME.doom,
    category: 'gear',
};
guard(BACKPACK_NAME.freedoom === BACKPACK_NAME.doom, 'the Backpack is one item in both games');

/* ammo is a quantity held against the backpack's capacity, not a count toward a whole (design
 * rule 12); a kind Freedoom names apart is its own pair of counters */
const AMMO_KINDS = ['bullets', 'shells', 'rockets', 'cells'] as const;
const AMMO_SINGULAR: Record<(typeof AMMO_KINDS)[number], Named> = {
    bullets: short('Bullet', 'Bullet'),
    shells: short('Shell', 'Shell'),
    rockets: short('Rocket', 'Missile'),
    cells: short('Cell', 'Energy'),
};
const ammoIds = (kind: (typeof AMMO_KINDS)[number]): string[] =>
    GAME_NAMES.map(n => idIn(kind, AMMO_NAMES[kind], n)).filter(
        (id, i, all) => all.indexOf(id) === i,
    );
const AMMO_COUNTERS: CatalogueCounter[] = AMMO_KINDS.flatMap(kind =>
    GAME_NAMES.filter(
        n => n === 'doom' || AMMO_NAMES[kind].freedoom !== AMMO_NAMES[kind].doom,
    ).flatMap((n): CatalogueCounter[] => {
        const id = idIn(kind, AMMO_NAMES[kind], n);
        return [
            { id, icon: kind, label: AMMO_NAMES[kind][n], max: `${id}Max`, amount: true },
            { id: `${id}Max`, label: `${AMMO_SINGULAR[kind][n]} capacity` },
        ];
    }),
);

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
    ...AMMO_COUNTERS,
];

/* the level guide's questions (DOOM-14): the map's pins answer them (a key's pin links its
 * doors, a door's its key, the exit's names what it needs), and wayfind routes to them */
const KEYS: CatalogueItem[] = KEY_HOLDABLES.flatMap(itemsOf);
const WEAPONS: CatalogueItem[] = WEAPON_HOLDABLES.flatMap(itemsOf);

const ITEM_GUIDE = [...KEY_HOLDABLES, ...WEAPON_HOLDABLES].flatMap(itemGuideOf);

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
            ...keyIdsOfColour(colour).map(id => ({ not: { has: id } })),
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
    /* the game's manual (manual.ts; manual.test.ts holds it, DOOMREF-01 to DOOMREF-05) */
    reference: DOOM_MANUAL,
    manual: DOOM_MANUAL_PAGES,
    /* a tapped weapon or key says what it does (DOOM-38) */
    itemGuide: ITEM_GUIDE,
    /* whose names the IWAD goes by (names.ts): none shuffles anything */
    variants: [
        { id: 'doom', label: 'Doom' },
        { id: 'freedoom', label: 'Freedoom' },
    ],
    inventoryLayouts: [
        {
            kind: 'slotGrid',
            id: 'weapons',
            title: 'Weapons',
            columns: 3,
            slots: WEAPON_HOLDABLES.flatMap(slotsOf),
        },
        {
            kind: 'slotGrid',
            id: 'keys',
            title: 'Keys',
            columns: 3,
            slots: KEY_HOLDABLES.flatMap(slotsOf),
        },
        /* the game's own kinds only: the other game's counters aren't in the state, so they're
         * left out rather than shown as unknown. On the title, where the decoder reads no ammo
         * (DOOM-02), the card is left out too. */
        {
            kind: 'counters',
            id: 'ammo',
            title: 'Ammo',
            counters: AMMO_KINDS.flatMap(ammoIds),
            hideMissing: true,
        },
        {
            kind: 'counters',
            id: 'level',
            title: 'This level',
            counters: ['kills', 'items', 'secrets'],
        },
    ],
    chips: CHIPS,
    /*
     * Map pin categories (tools/pins.ts tags each pickup); the small stuff starts hidden. A pickup's
     * pin is ticked once the item has left the level, so it reads "Collected" (DOOM-21). A secret
     * keeps the core's "Opened" until the sdk has a word for a place found: set it once core #198
     * lands.
     */
    pinCategories: [
        /* a secret's card says where it is (describeSecret's first sentence), after its goal's line
         * says which one; how it opens waits for the player to ask */
        {
            id: 'secrets',
            label: 'Secrets',
            shownByDefault: true,
            icon: 'secret',
            cardSentences: 1,
            doneWord: 'Found',
        },
        /* a door is gone through again: once opened it keeps its route and its line in the AI's list */
        {
            id: 'doors',
            label: 'Doors',
            shownByDefault: true,
            icon: 'door',
            doneWord: 'Opened',
            stillAPlace: true,
        },
        {
            id: 'switches',
            label: 'Switches',
            shownByDefault: true,
            icon: 'switch',
            doneWord: 'Activated',
        },
        { id: 'keys', label: 'Keys', shownByDefault: true, icon: 'key', doneWord: 'Collected' },
        {
            id: 'weapons',
            label: 'Weapons',
            shownByDefault: true,
            icon: 'weapon',
            doneWord: 'Collected',
        },
        {
            id: 'powerups',
            label: 'Power-ups',
            shownByDefault: true,
            icon: 'powerup',
            doneWord: 'Collected',
        },
        {
            id: 'health',
            label: 'Health',
            shownByDefault: true,
            icon: 'health',
            doneWord: 'Collected',
        },
        { id: 'armor', label: 'Armor', shownByDefault: true, icon: 'armor', doneWord: 'Collected' },
        {
            id: 'ammo',
            label: 'Ammo boxes',
            shownByDefault: true,
            icon: 'ammo',
            doneWord: 'Collected',
        },
        {
            id: 'ammo_small',
            label: 'Single ammo',
            shownByDefault: false,
            icon: 'ammo',
            doneWord: 'Collected',
        },
        {
            id: 'bonuses',
            label: 'Health & armor bonuses',
            shownByDefault: false,
            icon: 'bonus',
            doneWord: 'Collected',
        },
    ],
    /*
     * Ref's Monsters (DOOM-17): every kind the player's levels place, named as their game names
     * it, built from their WADs (tools/bestiary.ts). Doom keeps no record of the monsters met, so
     * no entry has a `seenWhen`; the names are no spoiler (DOOM-20: Doom's and Freedoom's manuals
     * name them), so the list names them all at every spoiler level, while each one's levels wait
     * for the Everything level or a Reveal (QUEST-13, QUEST-14).
     */
    actorNotes: {
        file: BESTIARY_NOTES_FILE,
        reference: {
            id: MONSTERS_SECTION_ID,
            title: 'Monsters',
            intro: 'Every kind of monster your levels place, read from your own WADs.',
            namesSafe: true,
            /* DOOM-34 */
            filters: MONSTER_FILTERS,
        },
    },
};
