/*
 * Whose names the game being played uses, and what it calls everything the player picks up,
 * holds and fires. Freedoom renames Doom's pickups as it renames its monsters (monsters.ts), so a
 * Freedoom game never shows Doom's: the Inventory, the Map's pins, the level guide's rows and the
 * chips all name a thing from here (DOOM-18).
 *
 * Doom's names are the ones the pack always used. Freedoom's are its manual's (the weapons, ammo,
 * health, armor, keys and special items tables; BSD); its IWADs' DEHACKED strings say the same
 * where they name the thing (TAG_SHOTGUN, GOTBLUECARD), which names.freedoom.test.ts checks on the
 * real WADs.
 */
import { guardNotNull } from '@gameslate/sdk';
import type { DoomKeyId, DoomWeaponId } from './decode.js';
import type { KeyColourName } from './guide-flags.js';

/** Whose names a game goes by: id's IWADs', or Freedoom's. */
export type GameNames = 'doom' | 'freedoom';

export const GAME_NAMES: readonly GameNames[] = ['doom', 'freedoom'];

/** What one thing is called in each game. */
export interface Named {
    readonly doom: string;
    readonly freedoom: string;
}

/* Freedoom's IWADs, by file name: Phase 1, Phase 2 and FreeDM */
const FREEDOOM_IWADS = new Set(['freedoom1', 'freedoom2', 'freedm']);

/**
 * Whose names a game uses, by its IWAD's file name, as the live source reads it from the command
 * line and the extractor from its WAD list (the campaign rule, campaigns.ts). An IWAD the port
 * picked by itself (null) is id's.
 */
export function namesFor(iwad: string | null): GameNames {
    if (iwad === null) return 'doom';
    const stem = (iwad.split(/[\\/]/).pop() ?? iwad).replace(/\.wad$/i, '').toLowerCase();
    return FREEDOOM_IWADS.has(stem) ? 'freedoom' : 'doom';
}

const KEYS = {
    blue_keycard: { doom: 'Blue Keycard', freedoom: 'Blue Passcard' },
    yellow_keycard: { doom: 'Yellow Keycard', freedoom: 'Yellow Passcard' },
    red_keycard: { doom: 'Red Keycard', freedoom: 'Red Passcard' },
    blue_skull: { doom: 'Blue Skull Key', freedoom: 'Blue Skeleton Key' },
    yellow_skull: { doom: 'Yellow Skull Key', freedoom: 'Yellow Skeleton Key' },
    red_skull: { doom: 'Red Skull Key', freedoom: 'Red Skeleton Key' },
} as const satisfies Record<DoomKeyId, Named>;

const WEAPONS = {
    fist: { doom: 'Fist', freedoom: 'Fist' },
    pistol: { doom: 'Pistol', freedoom: 'Handgun' },
    shotgun: { doom: 'Shotgun', freedoom: 'Pump-action Shotgun' },
    chaingun: { doom: 'Chaingun', freedoom: 'Minigun' },
    rocket_launcher: { doom: 'Rocket Launcher', freedoom: 'Missile Launcher' },
    plasma_rifle: { doom: 'Plasma Rifle', freedoom: 'Polaric Energy Weapon' },
    bfg9000: { doom: 'BFG 9000', freedoom: 'SKAG 1337' },
    chainsaw: { doom: 'Chainsaw', freedoom: 'Ripsaw' },
    super_shotgun: { doom: 'Super Shotgun', freedoom: 'Double-barrelled Shotgun' },
} as const satisfies Record<DoomWeaponId, Named>;

const BACKPACK: Named = { doom: 'Backpack', freedoom: 'Backpack' };

/** The skill levels by Doom's id for each, in the order New Game lists them (gameskill_t's). */
export const DOOM_SKILLS = ['itytd', 'hntr', 'hmp', 'uv', 'nm'] as const;
export type DoomSkill = (typeof DOOM_SKILLS)[number];

/* Freedoom's as its manual's New Game table spells them, less the full stops two of them end on */
const SKILLS = {
    itytd: { doom: "I'm Too Young To Die", freedoom: 'Please Don’t Kill Me!' },
    hntr: { doom: 'Hey, Not Too Rough', freedoom: 'Will This Hurt?' },
    hmp: { doom: 'Hurt Me Plenty', freedoom: 'Bring On The Pain' },
    uv: { doom: 'Ultra-Violence', freedoom: 'Extreme Carnage' },
    nm: { doom: 'Nightmare!', freedoom: 'MAYHEM!' },
} as const satisfies Record<DoomSkill, Named>;

/** The keys, by their inventory id (decode.ts's DOOM_KEY_IDS). */
export const KEY_NAMES: Readonly<Record<DoomKeyId, Named>> = KEYS;
/** The weapons, by their inventory id (decode.ts's DOOM_WEAPON_IDS). */
export const WEAPON_NAMES: Readonly<Record<DoomWeaponId, Named>> = WEAPONS;
export const BACKPACK_NAME: Named = BACKPACK;
/** The skill levels, by Doom's id for each. */
export const SKILL_NAMES: Readonly<Record<DoomSkill, Named>> = SKILLS;

/** The four kinds of ammo, by their counter id, as the status bar's ammo counts name them. */
export const AMMO_NAMES = {
    bullets: { doom: 'Bullets', freedoom: 'Bullets' },
    shells: { doom: 'Shells', freedoom: 'Shells' },
    rockets: { doom: 'Rockets', freedoom: 'Missiles' },
    cells: { doom: 'Cells', freedoom: 'Energy' },
} as const satisfies Record<string, Named>;

/** Every pickup a map places, by its THINGS type (doomwiki.org/wiki/Thing_types). */
export const PICKUP_NAMES: ReadonlyMap<number, Named> = new Map<number, Named>([
    [5, KEYS.blue_keycard],
    [6, KEYS.yellow_keycard],
    [13, KEYS.red_keycard],
    [40, KEYS.blue_skull],
    [39, KEYS.yellow_skull],
    [38, KEYS.red_skull],
    [2005, WEAPONS.chainsaw],
    [2001, WEAPONS.shotgun],
    [82, WEAPONS.super_shotgun],
    [2002, WEAPONS.chaingun],
    [2003, WEAPONS.rocket_launcher],
    [2004, WEAPONS.plasma_rifle],
    [2006, WEAPONS.bfg9000],
    [8, BACKPACK],
    [2022, { doom: 'Invulnerability', freedoom: 'Vanguard Device' }],
    [2023, { doom: 'Berserk', freedoom: 'Strength Symbiote' }],
    [2024, { doom: 'Partial Invisibility', freedoom: 'Invisibility Cloak' }],
    [2025, { doom: 'Radiation Suit', freedoom: 'Rescue Operations Suit' }],
    [2026, { doom: 'Computer Area Map', freedoom: 'Area Survey Map' }],
    [2045, { doom: 'Light Amplification Visor', freedoom: 'Low-Light Goggles' }],
    [83, { doom: 'Megasphere', freedoom: 'Negentropic Surge' }],
    [2013, { doom: 'Soulsphere', freedoom: 'Ectoplasmic Surge' }],
    [2018, { doom: 'Green Armor', freedoom: 'Force Field Armor Vest' }],
    [2019, { doom: 'Blue Armor', freedoom: 'Attuned Force Field Armor Vest' }],
    [2012, { doom: 'Medikit', freedoom: 'Large Health Refill' }],
    [2011, { doom: 'Stimpack', freedoom: 'Small Health Refill' }],
    [2048, { doom: 'Box of Bullets', freedoom: 'Case of Bullets' }],
    [2049, { doom: 'Box of Shells', freedoom: 'Box of Shotgun Shells' }],
    [2046, { doom: 'Box of Rockets', freedoom: 'Crate of Missiles' }],
    [17, { doom: 'Cell Pack', freedoom: 'Large Energy Recharge' }],
    [2007, { doom: 'Clip', freedoom: 'Bullets' }],
    [2008, { doom: '4 Shotgun Shells', freedoom: 'Shotgun Shells' }],
    [2010, { doom: 'Rocket', freedoom: 'Missile' }],
    [2047, { doom: 'Energy Cell', freedoom: 'Small Energy Recharge' }],
    [2014, { doom: 'Health Bonus', freedoom: 'Health Boost' }],
    [2015, { doom: 'Armor Bonus', freedoom: 'Armor Boost' }],
]);

/** A pickup's name in this game; throws for a type no table names. */
export function getPickupName(type: number, names: GameNames): string {
    const named = PICKUP_NAMES.get(type);
    guardNotNull(named, `no pickup of thing type ${type}`);
    return named[names];
}

/* a Freedoom thing whose name differs from Doom's is its own inventory item or counter */
const FREEDOOM_ID_PREFIX = 'freedoom_';

/**
 * The inventory item or counter id a held thing has in this game: Doom's id, or, where Freedoom
 * names it differently, Freedoom's own (`freedoom_pistol`), which the catalogue labels with
 * Freedoom's name and shows only in a Freedoom game (catalogue.ts). One named alike in both
 * (the Fist, the Backpack, Bullets) is one id.
 */
export function idIn(id: string, named: Named, names: GameNames): string {
    return names === 'freedoom' && named.freedoom !== named.doom
        ? `${FREEDOOM_ID_PREFIX}${id}`
        : id;
}

/**
 * A skill level's `state.difficulty` id in this game: Freedoom names every one apart, so each is
 * its own difficulty (`freedoom_hmp`), which the registry's manifest labels with Freedoom's name
 * (DOOM-18): the core labels a difficulty by its id alone.
 */
export const skillIdIn = (skill: DoomSkill, names: GameNames): string =>
    idIn(skill, SKILL_NAMES[skill], names);

/** A skill level's difficulty id in either game: a pin or row gated on it holds in both. */
export const skillIdsOf = (skill: DoomSkill): string[] => GAME_NAMES.map(n => skillIdIn(skill, n));

/** A difficulty id's skill level as the game that sends it names it; undefined for an id no game sends. */
export function findSkillLabel(difficulty: string): string | undefined {
    for (const skill of DOOM_SKILLS)
        for (const names of GAME_NAMES)
            if (skillIdIn(skill, names) === difficulty) return SKILL_NAMES[skill][names];
    return undefined;
}

/** Every inventory id, in either game, of the keys of one colour (any of them opens its doors). */
export const keyIdsOfColour = (colour: KeyColourName): string[] =>
    Object.entries(KEY_NAMES)
        .filter(([id]) => id.startsWith(`${colour}_`))
        .flatMap(([id, named]) => GAME_NAMES.map(n => idIn(id, named, n)));
