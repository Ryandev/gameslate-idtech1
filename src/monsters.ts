/*
 * Doom's monsters, by their THINGS type: what each is called in the game being played, its
 * sprite, and the engine's own numbers for it. Ref's monster list (tools/bestiary.ts) and the
 * Map's live dots (things.ts) both name a monster from here, so a dot's card finds its Ref facts.
 *
 * Names: Doom's are its cast call's; Freedoom gives every monster its own name and sprite
 * (Freedoom's manual, BSD; its IWADs' DEHACKED cast strings say the same, which
 * bestiary.test.ts checks on the real WAD), so a Freedoom game never shows Doom's. Freedoom names
 * no monster for the two Wolfenstein and Commander Keen secret-level types: a Freedoom game
 * leaves those out of Ref and labels their dots "Monster".
 *
 * Numbers: spawn health, speed and pain chance from the engine's mobjinfo table (id Software's
 * linuxdoom-1.10 info.c, which dsda-doom and Chocolate Doom keep), committed under the
 * 2026-12-16 ruling (data-licensing.md: "Leave the payout tables in, its just numbers"):
 * a few stock figures per monster, none read from the player's files.
 * Drops are P_KillMobj's (p_inter.c).
 * A PWAD's DEHACKED patch can change any of them: Ref then shows the stock figures (README).
 */

/** Ref's monster list: the asset that builds it, and the notes file the catalogue names (a
 * `notes` output's path). Here, not in tools/, so the live bundle's catalogue imports no asset code. */
export const BESTIARY_ASSET = 'enemies';
export const BESTIARY_NOTES_FILE = `notes/${BESTIARY_ASSET}.json`;

/** Whose names a game's monsters go by: id's IWADs', or Freedoom's. */
export type MonsterNames = 'doom' | 'freedoom';

/** What a monster leaves when killed, by the drop's own name in each game. */
const DROPS = {
    clip: { doom: 'Clip', freedoom: 'Bullets' },
    shotgun: { doom: 'Shotgun', freedoom: 'Pump-action Shotgun' },
    chaingun: { doom: 'Chaingun', freedoom: 'Minigun' },
} as const;

export interface Monster {
    /** its THINGS type (doomednum) */
    type: number;
    /** the four-letter sprite name its frames start with */
    sprite: string;
    names: { doom: string; freedoom?: string };
    /** mobjinfo spawnhealth */
    hp: number;
    /** mobjinfo speed: map units a walking step */
    speed: number;
    /** mobjinfo painchance: out of 256 hits, how many make it flinch */
    painChance: number;
    drop?: keyof typeof DROPS;
    /** how to fight it, our own words; no monster's or weapon's name, which differ by game */
    tip: string;
}

/* The cast call's order (the manual's too), then the secret levels' two */
export const MONSTERS: readonly Monster[] = [
    {
        type: 3004,
        sprite: 'POSS',
        names: { doom: 'Zombieman', freedoom: 'Zombie' },
        hp: 20,
        speed: 8,
        painChance: 200,
        drop: 'clip',
        tip: 'Weak and a poor shot: your starting gun is enough. Pick up the ammo it drops.',
    },
    {
        type: 9,
        sprite: 'SPOS',
        names: { doom: 'Shotgun Guy', freedoom: 'Shotgun Zombie' },
        hp: 30,
        speed: 8,
        painChance: 170,
        drop: 'shotgun',
        tip: 'Its blast hurts most up close: drop it from range before it fires.',
    },
    {
        type: 65,
        sprite: 'CPOS',
        names: { doom: 'Heavy Weapon Dude', freedoom: 'Minigun Zombie' },
        hp: 70,
        speed: 8,
        painChance: 170,
        drop: 'chaingun',
        tip: 'Keeps firing while it sees you: get out of its sight, then hit it hard.',
    },
    {
        type: 3001,
        sprite: 'TROO',
        names: { doom: 'Imp', freedoom: 'Serpentipede' },
        hp: 60,
        speed: 8,
        painChance: 200,
        tip: 'Sidestep its slow fireballs; up close it claws instead, so keep some room.',
    },
    {
        type: 3002,
        sprite: 'SARG',
        names: { doom: 'Demon', freedoom: 'Flesh Worm' },
        hp: 150,
        speed: 10,
        painChance: 180,
        tip: 'Bites only: back away as it rushes you and keep firing. It takes several hits.',
    },
    {
        type: 58,
        sprite: 'SARG',
        names: { doom: 'Spectre', freedoom: 'Stealth Worm' },
        hp: 150,
        speed: 10,
        painChance: 180,
        tip: 'Hard to see in the dark: watch for the shimmer and fire where it moves.',
    },
    {
        type: 3006,
        sprite: 'SKUL',
        names: { doom: 'Lost Soul', freedoom: 'Hatchling' },
        hp: 100,
        speed: 8,
        painChance: 256,
        tip: 'Lunges in a straight line: step aside as it charges, then shoot it.',
    },
    {
        type: 3005,
        sprite: 'HEAD',
        names: { doom: 'Cacodemon', freedoom: 'Trilobite' },
        hp: 400,
        speed: 8,
        painChance: 128,
        tip: 'Floats and spits slow energy balls: strafe them and keep up steady fire.',
    },
    {
        type: 69,
        sprite: 'BOS2',
        names: { doom: 'Hell Knight', freedoom: 'Pain Bringer' },
        hp: 500,
        speed: 8,
        painChance: 50,
        tip: 'Tough and throws fire: fight it from cover with your strongest weapon.',
    },
    {
        type: 3003,
        sprite: 'BOSS',
        names: { doom: 'Baron of Hell', freedoom: 'Pain Lord' },
        hp: 1000,
        speed: 8,
        painChance: 50,
        tip: 'Takes a lot of punishment: keep your distance, dodge, and use heavy weapons.',
    },
    {
        type: 68,
        sprite: 'BSPI',
        names: { doom: 'Arachnotron', freedoom: 'Technospider' },
        hp: 500,
        speed: 12,
        painChance: 128,
        tip: 'Fires a fast stream of energy: duck behind cover and strike between bursts.',
    },
    {
        type: 71,
        sprite: 'PAIN',
        names: { doom: 'Pain Elemental', freedoom: 'Matribite' },
        hp: 400,
        speed: 8,
        painChance: 128,
        tip: 'Spits out flying young: kill it quickly, before they fill the room.',
    },
    {
        type: 66,
        sprite: 'SKEL',
        names: { doom: 'Revenant', freedoom: 'Octaminator' },
        hp: 300,
        speed: 10,
        painChance: 100,
        tip: 'Its missiles home in: put a wall or a pillar between you and them.',
    },
    {
        type: 67,
        sprite: 'FATT',
        names: { doom: 'Mancubus', freedoom: 'Combat Slug' },
        hp: 600,
        speed: 8,
        painChance: 80,
        tip: 'Slow, with fire in wide spreads: step through the gaps and circle it.',
    },
    {
        type: 64,
        sprite: 'VILE',
        names: { doom: 'Arch-vile', freedoom: 'Necromancer' },
        hp: 700,
        speed: 15,
        painChance: 10,
        tip: 'Raises the dead and burns you while it sees you: take it out first, from cover.',
    },
    {
        type: 7,
        sprite: 'SPID',
        names: { doom: 'Spider Mastermind', freedoom: 'Large Technospider' },
        hp: 3000,
        speed: 12,
        painChance: 40,
        tip: 'Its gun hits instantly: shoot from behind cover and duck back between volleys.',
    },
    {
        type: 16,
        sprite: 'CYBR',
        names: { doom: 'Cyberdemon', freedoom: 'Assault Tripod' },
        hp: 4000,
        speed: 16,
        painChance: 20,
        tip: 'Its missiles hit hard and blasts don’t hurt it: keep moving and keep firing.',
    },
    {
        type: 84,
        sprite: 'SSWV',
        names: { doom: 'Wolfenstein SS' },
        hp: 50,
        speed: 8,
        painChance: 170,
        drop: 'clip',
        tip: 'Fires quick bursts: strike first. It drops ammo.',
    },
    {
        type: 72,
        sprite: 'KEEN',
        names: { doom: 'Commander Keen' },
        hp: 100,
        speed: 0,
        painChance: 256,
        tip: 'Hangs in place and never fights back: shooting it may open a door.',
    },
];

const BY_TYPE = new Map(MONSTERS.map(m => [m.type, m]));

export const findMonster = (type: number): Monster | undefined => BY_TYPE.get(type);

/** A monster's name in this game, or undefined where the game names none for it. */
export const monsterName = (m: Monster, names: MonsterNames): string | undefined =>
    names === 'freedoom' ? m.names.freedoom : m.names.doom;

/** What it drops, as this game names it. */
export const dropName = (m: Monster, names: MonsterNames): string | undefined =>
    m.drop === undefined ? undefined : DROPS[m.drop][names];

/* Freedoom's IWADs, by file name: Phase 1, Phase 2 and FreeDM */
const FREEDOOM_IWADS = new Set(['freedoom1', 'freedoom2', 'freedm']);

/**
 * Whose names a game uses, by its IWAD's file name, as the live source reads it from the command
 * line and the extractor from its WAD list (the campaign rule, campaigns.ts). An IWAD the port
 * picked by itself (null) is id's.
 */
export function monsterNamesFor(iwad: string | null): MonsterNames {
    if (iwad === null) return 'doom';
    const stem = (iwad.split(/[\\/]/).pop() ?? iwad).replace(/\.wad$/i, '').toLowerCase();
    return FREEDOOM_IWADS.has(stem) ? 'freedoom' : 'doom';
}
