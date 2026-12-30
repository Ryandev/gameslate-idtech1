/*
 * The player's best on every level of the campaign, which dsda-doom keeps itself (`wad_stats`, saved
 * as stats.txt in its data folder, a demo's run never counted). The source reads the table, the
 * state carries it as counters named by map (`record.E1M3.kills`), and the pack draws it as
 * Missions' "Your best on each level" (DOOM-24).
 */
import type { Bytes, GameState, PackViewContext, TimelineView } from '@mabelguide/sdk';
import { guard, readCounter } from '@mabelguide/sdk';
import { ATTRACT_DEMO_FLAG, campaignMapId, findCampaign, mapNameOf } from './campaigns.js';
import { DOOM_SKILLS, SKILL_NAMES, type GameNames } from './names.js';
import { DSDA_0_30_1 as O } from './offsets.js';

/** One level's record. Each best is the most in any one run on `skill`, not all in the same run. */
export interface LevelRecord {
    /** the map's lump name, upper case: `E1M3`, `MAP07` */
    map: string;
    /** the hardest skill finished, 1 to 5 (gameskill + 1); 0 until the level is finished */
    skill: number;
    exits: number;
    kills: number;
    items: number;
    secrets: number;
    /** the level's totals on that skill; -1 until a finish with monsters */
    maxKills: number;
    maxItems: number;
    maxSecrets: number;
}

const LUMP_BYTES = 8;
/* the engine sizes the table by the WADs' maps, a few dozen: past this it isn't the table, and its
 * counters (8 a map) would near the sdk's limit for a state */
const MAX_MAPS = 300;
/* a map's lump name; the engine's own table can hold no other */
const MAP_NAME = /^[A-Z0-9_]+$/;

function lumpName(row: Bytes): string {
    const raw = row.subarray(O.mapStats.lump, O.mapStats.lump + LUMP_BYTES);
    const nul = raw.indexOf(0);
    return raw.toString('latin1', 0, nul === -1 ? LUMP_BYTES : nul).toUpperCase();
}

/** dsda-doom's table of levels. `bytes` reads the game's memory and stops the poll when it can't. */
export function readLevelRecords(
    wadStats: bigint,
    bytes: (addr: bigint, length: number) => Bytes,
): LevelRecord[] {
    const head = bytes(wadStats, O.wadStats.sizeof);
    const count = head.readInt32LE(O.wadStats.mapCount);
    if (count === 0) return [];
    guard(count > 0 && count <= MAX_MAPS, () => `wad_stats holds ${count} maps`);
    const table = bytes(head.readBigUInt64LE(O.wadStats.maps), count * O.mapStats.sizeof);
    return Array.from({ length: count }, (_, i) => {
        const row = table.subarray(i * O.mapStats.sizeof, (i + 1) * O.mapStats.sizeof);
        return {
            map: lumpName(row),
            skill: row.readInt32LE(O.mapStats.bestSkill),
            exits: row.readInt32LE(O.mapStats.totalExits),
            kills: row.readInt32LE(O.mapStats.bestKills),
            items: row.readInt32LE(O.mapStats.bestItems),
            secrets: row.readInt32LE(O.mapStats.bestSecrets),
            maxKills: row.readInt32LE(O.mapStats.maxKills),
            maxItems: row.readInt32LE(O.mapStats.maxItems),
            maxSecrets: row.readInt32LE(O.mapStats.maxSecrets),
        };
    }).filter(r => MAP_NAME.test(r.map));
}

const PREFIX = 'record.';
const NIGHTMARE = DOOM_SKILLS.length;

const RATIOS = [
    { id: 'kills', label: 'Kills' },
    { id: 'items', label: 'Items' },
    { id: 'secrets', label: 'Secrets' },
] as const;
type RatioId = (typeof RATIOS)[number]['id'];
const TOTAL = { kills: 'maxKills', items: 'maxItems', secrets: 'maxSecrets' } as const satisfies Record<
    RatioId,
    keyof LevelRecord
>;

/*
 * The engine counts no kills on Nightmare, where the dead come back: a best of 0 there is one it
 * didn't keep. (A later finish on Ultra-Violence does set it.)
 */
const isKept = (r: LevelRecord, id: RatioId) =>
    r[TOTAL[id]] >= 0 && !(id === 'kills' && r.skill === NIGHTMARE && r.kills === 0 && r.maxKills > 0);

/** The records as counters: every level's finishes, and what is kept of a finished one. */
export function recordCounters(records: readonly LevelRecord[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const r of records) {
        out[`${PREFIX}${r.map}.exits`] = r.exits;
        if (r.exits === 0) continue;
        out[`${PREFIX}${r.map}.skill`] = r.skill;
        for (const { id } of RATIOS) {
            if (!isKept(r, id)) continue;
            out[`${PREFIX}${r.map}.${id}`] = r[id];
            out[`${PREFIX}${r.map}.${id}Total`] = r[TOTAL[id]];
        }
    }
    return out;
}

const EXITS_KEY = /^record\.([A-Z0-9_]+)\.exits$/;

interface LevelBest {
    map: string;
    finished: boolean;
    /** `Kills 24/30 · Items 5/5`; empty when the engine kept none, or the level has none */
    ratios: string;
    /** every kind full, one not, or one the engine didn't keep, so there's no saying */
    best: 'full' | 'short' | 'untold';
    skill: number | undefined;
}

function bestOf(kept: readonly { best: number; total: number }[]): LevelBest['best'] {
    if (kept.some(k => k.best < k.total)) return 'short';
    return kept.length === RATIOS.length ? 'full' : 'untold';
}

/* every level the state has a record of, in the campaign's order (the names sort as they number) */
function levelBests(state: GameState): LevelBest[] {
    const maps = Object.keys(state.counters ?? {}).flatMap(key => EXITS_KEY.exec(key)?.[1] ?? []);
    return maps.sort().map(map => {
        const read = (id: string) => readCounter(state, `${PREFIX}${map}.${id}`);
        const kept = RATIOS.flatMap(({ id, label }) => {
            const best = read(id);
            const total = read(`${id}Total`);
            return best === undefined || total === undefined ? [] : [{ label, best, total }];
        });
        const finished = (read('exits') ?? 0) > 0;
        return {
            map,
            finished,
            /* a level with none of a kind has nothing to say of it */
            ratios: kept
                .filter(k => k.total > 0)
                .map(k => `${k.label} ${k.best}/${k.total}`)
                .join(' · '),
            best: bestOf(kept),
            skill: read('skill'),
        };
    });
}

/*
 * Counted as the rows' statuses say it: "short of 100%" is what `missed` marks, and the
 * level being played (`now`) if it is. A finish the engine
 * kept no full count of (Nightmare's kills) is neither short nor full, so it's said apart.
 */
const progressLine = (bests: readonly LevelBest[]) => {
    const count = (of: (b: LevelBest) => boolean) => bests.filter(of).length;
    const uncounted = count(b => b.finished && b.best === 'untold');
    return [
        `${count(b => b.finished)} of ${bests.length} finished`,
        `${count(b => b.best === 'short')} short of 100%`,
        ...(uncounted > 0 ? [`${uncounted} not fully counted by the game`] : []),
    ].join(', ');
};

/* the level being played by the player, not by a demo */
const playedMap = (state: GameState) =>
    state.phase === 'title' || state.flags[ATTRACT_DEMO_FLAG] === true
        ? undefined
        : mapNameOf(state.locationId);

function entryStatus(b: LevelBest, played: string | undefined) {
    if (b.map === played) return 'now';
    if (!b.finished) return 'later';
    /* "missed": finished, with something left */
    return b.best === 'short' ? 'missed' : 'done';
}

const gameNames = (state: GameState): GameNames =>
    state.variant === 'freedoom' ? 'freedoom' : 'doom';

type LevelNames = Pick<PackViewContext, 'locationName'>;
const NO_NAMES: LevelNames = { locationName: () => undefined };

/* Final Doom's names start "level 3: ", which the map's own name says already */
const LEVEL_NUMBER = /^level \d+:\s*/i;

/*
 * `E1M1: Its Name`, as the Map calls it, for a level the player has reached: finished, or being
 * played. The core hands over every level's name and never gates this list, nor tells the pack the
 * spoiler level, so a level still ahead goes by its number alone, whatever the level (DOOM-31).
 */
function levelTitle(
    b: LevelBest,
    played: string | undefined,
    nameOf: (map: string) => string | undefined,
) {
    const name = b.finished || b.map === played ? nameOf(b.map) : undefined;
    if (name === undefined) return b.map;
    /* most WADs' names start with the map's own */
    return name.toUpperCase().startsWith(b.map) ? name : `${b.map}: ${name.replace(LEVEL_NUMBER, '')}`;
}

/** Missions' list of the campaign's levels, each with the player's best; none without records. */
export function levelRecordsView(state: GameState, names: LevelNames = NO_NAMES): TimelineView[] {
    const bests = levelBests(state);
    if (bests.length === 0) return [];
    const played = playedMap(state);
    const campaign = findCampaign(state.flags);
    const nameOf = (map: string) =>
        campaign === undefined ? undefined : names.locationName(campaignMapId(campaign, map));
    return [
        {
            id: 'level_records',
            /* the campaign's own levels: Main Quests, not Side */
            group: 'main',
            title: 'Your best on each level',
            subtitle: progressLine(bests),
            entries: bests.map(b => {
                const skill = DOOM_SKILLS[(b.skill ?? 0) - 1];
                return {
                    id: b.map.toLowerCase(),
                    title: levelTitle(b, played, nameOf),
                    when: b.finished ? b.ratios || 'Finished' : 'Not finished yet',
                    ...(skill ? { detail: `On ${SKILL_NAMES[skill][gameNames(state)]}` } : {}),
                    status: entryStatus(b, played),
                };
            }),
        },
    ];
}

/** What the AI is told of them: how far the player has come through the campaign. */
export function recordFacts(state: GameState): string[] {
    const bests = levelBests(state);
    return bests.length === 0 ? [] : [`levels of this campaign: ${progressLine(bests)}`];
}
