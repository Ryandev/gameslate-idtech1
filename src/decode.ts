import type { GamePhase, GameState } from '@mabelguide/sdk';
import { ATTRACT_DEMO_FLAG, campaignFlag, campaignMapId, TITLE_LOCATION_ID } from './campaigns.js';
import { itemFlags, liveEnemies, lyingKeyColours, presentItems, type RawThing } from './things.js';
import {
    KEY_COLOURS,
    keyDoneFlag,
    keyLyingFlag,
    levelFinishedFlag,
    secretFoundFlag,
} from './guide-flags.js';
import {
    AMMO_NAMES,
    DOOM_SKILLS,
    idIn,
    KEY_NAMES,
    skillIdIn,
    WEAPON_NAMES,
    type GameNames,
} from './names.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { doorFlags, type DoorState } from './doors-live.js';
import { switchFlags, type SwitchState } from './switches-live.js';
import { recordCounters, type LevelRecord } from './records.js';

/* What the memory source reads each tick, already split into plain fields (see source.ts). */
export interface DoomRawSnapshot {
    timestamp: number;
    /** The WAD set being played (campaigns.ts); null when not known (the demo page's engine
     * started without -iwad). */
    campaign: string | null;
    /** whose names the game goes by, from its IWAD's file name (names.ts) */
    names: GameNames;
    gamestate: number;
    gamemode: number;
    menuActive: number;
    /** non-zero while a demo plays: the title screen's attract loop, not the player */
    demoPlayback: number;
    skill: number;
    episode: number;
    map: number;
    levelTimeTics: number;
    /** player->mo->health while in a level; player->health between levels */
    health: number;
    armor: number;
    cards: readonly number[];
    backpack: number;
    readyWeapon: number;
    weaponOwned: readonly number[];
    ammo: readonly number[];
    maxAmmo: readonly number[];
    kills: number;
    items: number;
    secrets: number;
    totalKills: number;
    totalItems: number;
    totalSecrets: number;
    /** null when the player has no map object (menus, intermission) */
    mobj: { x: number; y: number; z: number; angle: number } | null;
    /** consoleplayer: the slot of players[] this PC plays (0 in a demo) */
    consolePlayer: number;
    /** the other players in the game (playeringame[]): their slot and map object (COOP) */
    others: readonly { slot: number; mobj: DoomRawSnapshot['mobj'] }[];
    /** sector_t.flags for every sector of the current map */
    sectorFlags: readonly number[];
    /** the level's live map objects (things.ts) */
    things: readonly RawThing[];
    /** present-flags of every placed item seen since this level started */
    itemsSeen: readonly string[];
    /** the level's one-time switches (switches-live.ts); absent where they aren't read */
    switches?: readonly SwitchState[];
    /** the level's doors (doors-live.ts); absent where they aren't read */
    doors?: readonly DoorState[];
    /** the player's best on each level (records.ts); absent from an engine that keeps none */
    records?: readonly LevelRecord[];
}

export const DOOM_KEY_IDS = [
    'blue_keycard',
    'yellow_keycard',
    'red_keycard',
    'blue_skull',
    'yellow_skull',
    'red_skull',
] as const;
export type DoomKeyId = (typeof DOOM_KEY_IDS)[number];
/* weapontype_t order */
export const DOOM_WEAPON_IDS = [
    'fist',
    'pistol',
    'shotgun',
    'chaingun',
    'rocket_launcher',
    'plasma_rifle',
    'bfg9000',
    'chainsaw',
    'super_shotgun',
] as const;
export type DoomWeaponId = (typeof DOOM_WEAPON_IDS)[number];
/* ammotype_t order */
const AMMO = ['bullets', 'shells', 'cells', 'rockets'] as const;

const FIXED_ONE = 65536;
const ANGLE_FULL = 2 ** 32;
const TICS_PER_SECOND = 35;

/** The map's lump name: `MAP01` (Doom II-style IWADs) or `E1M1`. */
export function mapNameFor(gamemode: number, episode: number, map: number): string {
    return gamemode === O.gamemode.commercial
        ? `MAP${String(map).padStart(2, '0')}`
        : `E${episode}M${map}`;
}

/* The demo page's engine started without -iwad names no campaign, and is taken for id's first game
 * of its mode; dsda-doom's own list always names one (loaded-wads.ts, DOOM-27). */
const campaignOrDefault = (raw: DoomRawSnapshot) =>
    raw.campaign ?? (raw.gamemode === O.gamemode.commercial ? 'doom2' : 'doom');

/** The location id: the map within its campaign (`plutonia.map01`). */
export function mapIdFor(raw: DoomRawSnapshot): string {
    return campaignMapId(campaignOrDefault(raw), mapNameFor(raw.gamemode, raw.episode, raw.map));
}

/* A demo playing a level, as opposed to the title's pictures between its reels. */
const isAttractDemoLevel = (raw: DoomRawSnapshot) =>
    raw.demoPlayback !== 0 && raw.gamestate === O.gamestate.level;

function phaseFor(raw: DoomRawSnapshot): GamePhase {
    /* the title screen plays real levels as demos: that's the title, not the player in a level */
    if (raw.demoPlayback) return 'title';
    switch (raw.gamestate) {
        case O.gamestate.level:
            return raw.menuActive !== O.menu.inactive ? 'paused' : 'in_stage';
        case O.gamestate.intermission:
        case O.gamestate.finale:
            return 'cutscene';
        default:
            return 'title';
    }
}

/** Little-endian bitset over sector indices: bit set = a secret sector the player has found. */
export function foundSecretsBitset(sectorFlags: readonly number[]): number[] {
    const bytes = Array<number>(Math.ceil(sectorFlags.length / 8)).fill(0);
    sectorFlags.forEach((flags, i) => {
        const found = (flags & O.secf.wasSecret) !== 0 && (flags & O.secf.secret) === 0;
        if (found) bytes[i >> 3] = (bytes[i >> 3] ?? 0) | (1 << (i & 7));
    });
    return bytes;
}

/* The map's secret sectors: found or not, each once dsda-doom marked it a secret. */
function secretFlags(mapId: string, sectorFlags: readonly number[]): Record<string, boolean> {
    const secretBits = O.secf.wasSecret | O.secf.secret;
    const found = foundSecretsBitset(sectorFlags);
    return Object.fromEntries(
        sectorFlags.flatMap((flags, i) =>
            flags & secretBits
                ? [[secretFoundFlag(mapId, i), ((found[i >> 3] ?? 0) & (1 << (i & 7))) !== 0]]
                : [],
        ),
    );
}

/*
 * What the level guide's objectives tick from (guide-flags.ts): each key held, each secret found
 * and the tally screen, named by this map; and which colours of key still lie in the level, for
 * the "Where is the blue key?" chips. All from fields already read for the rest of the state.
 */
function guideFlags(raw: DoomRawSnapshot): Record<string, boolean> {
    const mapId = mapIdFor(raw);
    const lying = lyingKeyColours(raw.things);
    const finished =
        raw.gamestate === O.gamestate.intermission || raw.gamestate === O.gamestate.finale;
    return {
        /* the game takes the keys as the level ends (G_PlayerFinishLevel): on the tally screen a
         * key row stays ticked rather than reading as lost */
        ...Object.fromEntries(
            DOOM_KEY_IDS.map((id, i) => [
                keyDoneFlag(mapId, id),
                finished || (raw.cards[i] ?? 0) !== 0,
            ]),
        ),
        ...secretFlags(mapId, raw.sectorFlags),
        [levelFinishedFlag(mapId)]: finished,
        ...Object.fromEntries(KEY_COLOURS.map(c => [keyLyingFlag(c), lying.has(c)])),
    };
}

function ownedIds<T extends string>(flags: readonly number[], ids: readonly T[]): T[] {
    return ids.filter((_, i) => (flags[i] ?? 0) !== 0);
}

function counters(raw: DoomRawSnapshot): Record<string, number> {
    const out: Record<string, number> = {
        health: raw.health,
        armor: raw.armor,
        kills: raw.kills,
        killsTotal: raw.totalKills,
        items: raw.items,
        itemsTotal: raw.totalItems,
        secrets: raw.secrets,
        secretsTotal: raw.totalSecrets,
        secretsLeft: Math.max(0, raw.totalSecrets - raw.secrets),
        levelSeconds: Math.floor(raw.levelTimeTics / TICS_PER_SECOND),
    };
    AMMO.forEach((ammo, i) => {
        /* each kind under its id in this game: Freedoom's Missiles aren't Doom's Rockets (DOOM-18) */
        const id = idIn(ammo, AMMO_NAMES[ammo], raw.names);
        out[id] = raw.ammo[i] ?? 0;
        out[`${id}Max`] = raw.maxAmmo[i] ?? 0;
    });
    return out;
}

/* a key's or weapon's inventory id in this game (names.ts): Freedoom's Handgun isn't Doom's
 * Pistol, so the Inventory names it as the game does (DOOM-18) */
const keyIdIn = (id: DoomKeyId, names: GameNames) => idIn(id, KEY_NAMES[id], names);
const weaponIdIn = (id: DoomWeaponId, names: GameNames) => idIn(id, WEAPON_NAMES[id], names);

/* What the player holds: keys, weapons and the backpack. */
function heldItems(raw: DoomRawSnapshot): Pick<GameState, 'inventory' | 'equipped'> {
    const ready = DOOM_WEAPON_IDS[raw.readyWeapon];
    return {
        inventory: [
            ...ownedIds(raw.cards, DOOM_KEY_IDS).map(id => keyIdIn(id, raw.names)),
            ...ownedIds(raw.weaponOwned, DOOM_WEAPON_IDS).map(id => weaponIdIn(id, raw.names)),
            ...(raw.backpack ? ['backpack'] : []),
        ],
        equipped: ready === undefined ? null : weaponIdIn(ready, raw.names),
    };
}

const monstersOf = (raw: DoomRawSnapshot) =>
    liveEnemies(raw.things, raw.names, {
        level: mapNameFor(raw.gamemode, raw.episode, raw.map),
        player: raw.mobj,
    });

/*
 * What the player's run reads: the marine's numbers, the map's secrets, items and monsters. On
 * the title and in its attract demos these are a demo's, not the player's, so they're left out.
 */
function runFields(
    raw: DoomRawSnapshot,
): Pick<GameState, 'counters' | 'flagSets' | 'inventory' | 'equipped' | 'flags' | 'enemies'> {
    return {
        counters: counters(raw),
        flagSets: { secrets: foundSecretsBitset(raw.sectorFlags) },
        ...heldItems(raw),
        flags: {
            ...itemFlags(new Set(raw.itemsSeen), presentItems(raw.things)),
            ...guideFlags(raw),
            ...switchFlags(mapIdFor(raw), raw.switches ?? []),
            ...doorFlags(mapIdFor(raw), raw.doors ?? []),
            /* read, not assumed: an attract demo sets it true over this, so a chip can ask
             * "not in a demo" */
            [ATTRACT_DEMO_FLAG]: false,
        },
        ...(raw.gamestate === O.gamestate.level
            ? { enemies: monstersOf(raw) }
            : {}),
    };
}

function positionOf(m: DoomRawSnapshot['mobj']): GameState['position'] {
    return m
        ? {
              x: m.x / FIXED_ONE,
              y: m.z / FIXED_ONE,
              z: m.y / FIXED_ONE,
              headingDeg: ((m.angle >>> 0) / ANGLE_FULL) * 360,
          }
        : null;
}

/*
 * The other marines of a co-op game or a co-op demo reel, each by their number on the Map: the
 * game's own player number (slot + 1), counting the local player as Player 1, so a marine keeps
 * their number while they stay. Only in a level, where they have a place; left out when nobody
 * else is in the game.
 */
function partnersOf(raw: DoomRawSnapshot): Pick<GameState, 'partners'> {
    if (raw.gamestate !== O.gamestate.level || raw.others.length === 0) return {};
    const locationId = mapIdFor(raw);
    return {
        partners: raw.others.map(({ slot, mobj }) => {
            const player = slot < raw.consolePlayer ? slot + 2 : slot + 1;
            const position = positionOf(mobj);
            return position ? { player, locationId, position } : { player, locationId };
        }),
    };
}

/*
 * An attract demo playing a level is shown as it plays: its map, its marine, the level's monsters
 * and the demo's own run (skill, health, ammo, weapons, keys, kills, items, secrets), so the whole
 * app follows the demo (DOOM-12). It is still the title (phase 'title'), so the core never keeps
 * any of it as the player's (SHELL-28), and the flag marks it as the demo's.
 */
function attractDemoState(raw: DoomRawSnapshot): GameState {
    const skill = DOOM_SKILLS[raw.skill];
    const run = runFields(raw);
    return {
        phase: 'title',
        provenance: { source: 'ram', asOf: raw.timestamp, frame: raw.levelTimeTics },
        locationId: mapIdFor(raw),
        variant: raw.names,
        ...(skill ? { difficulty: skillIdIn(skill, raw.names) } : {}),
        position: positionOf(raw.mobj),
        objectives: {},
        ...run,
        enemies: monstersOf(raw),
        ...partnersOf(raw),
        flags: { ...run.flags, [ATTRACT_DEMO_FLAG]: true },
    };
}

/**
 * The state, with the player's best on each level over whatever else it reads: the engine keeps
 * those of the player's own runs alone, so they hold on the title and over a demo too (DOOM-24).
 */
export function decodeDoomSnapshot(raw: DoomRawSnapshot): GameState {
    const state = playState(raw);
    if (!raw.records?.length) return state;
    return {
        ...state,
        counters: { ...state.counters, ...recordCounters(raw.records) },
        flags: { ...state.flags, [campaignFlag(campaignOrDefault(raw))]: true },
    };
}

function playState(raw: DoomRawSnapshot): GameState {
    if (isAttractDemoLevel(raw)) return attractDemoState(raw);
    const skill = DOOM_SKILLS[raw.skill];
    const phase = phaseFor(raw);
    const isTitle = phase === 'title';
    return {
        phase,
        provenance: { source: 'ram', asOf: raw.timestamp, frame: raw.levelTimeTics },
        /* between the demos' reels the title is a place of its own, with no map and no skill */
        locationId: isTitle ? TITLE_LOCATION_ID : mapIdFor(raw),
        /* the IWAD the player launched, so the title too: the Inventory's slots and names follow
         * it (catalogue.ts, DOOM-18) */
        variant: raw.names,
        /* labelled as the game names it, as the items are (names.ts, DOOM-18) */
        ...(skill && !isTitle ? { difficulty: skillIdIn(skill, raw.names) } : {}),
        position: isTitle ? null : positionOf(raw.mobj),
        objectives: {},
        ...(isTitle ? { flags: {} } : { ...runFields(raw), ...partnersOf(raw) }),
    };
}
