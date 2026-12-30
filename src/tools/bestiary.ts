/*
 * Ref's monster list (DOOM-17): every kind of monster the player's levels place on a
 * single-player skill, named as the game being played names it (monsters.ts), with the engine's
 * numbers, the levels it's placed on by skill (the card's Where), our tip (its Tip), and its
 * front-facing sprite from the
 * player's own WADs. Built on the player's PC; the levels and the pictures are never committed
 * (data-licensing.md).
 */
import { actorLabelToSlug, type ActorFacts, type AssetOutput } from '@mabelguide/sdk';
import {
    BESTIARY_ASSET,
    BOSS_CHOICE,
    dropName,
    KIND_FILTER,
    MONSTERS,
    monsterName,
    type Monster,
} from '../monsters.js';
import type { GameNames } from '../names.js';
import { findFrontFrame, type Rgba } from './textures.js';
import type { Thing } from './level.js';
import type { Wad } from './wad.js';

/* a sprite is drawn this many times as large, square pixels, as the inventory's are */
const PICTURE_SCALE = 2;
/* the most a Where line holds (the sdk's ActorFacts `where`, 0.22.0) */
const WHERE_LINE_CHARS = 400;
const PAIN_CHANCE_OUT_OF = 256;
const PERCENT = 100;
const MULTIPLAYER_ONLY = 0x10;

/* THINGS' skill bits (doomwiki.org/wiki/Thing), each with the skills it spawns on */
const SKILL_GROUPS = [
    { bit: 0x1, label: 'Not on skills 1–2' },
    { bit: 0x2, label: 'Not on skill 3' },
    { bit: 0x4, label: 'Not on skills 4–5' },
] as const;
/* the pace of most monsters (mobjinfo speed 8): a speed is told against it */
const USUAL_SPEED = 8;

export interface BestiaryMap {
    /** its marker's name: `E1M1`, `MAP01` */
    name: string;
    things: readonly Thing[];
}

export interface BestiaryCampaign {
    title: string;
    /** later WADs win, as in the engine: a PWAD's own monster sprites are drawn */
    wads: readonly Wad[];
    /** in the campaign's own order */
    maps: readonly BestiaryMap[];
}

/* Each skill group's levels a monster type is placed on, per campaign (same order as given). */
function placements(campaigns: readonly BestiaryCampaign[], type: number): Set<string>[][] {
    return campaigns.map(c =>
        SKILL_GROUPS.map(
            g =>
                new Set(
                    c.maps
                        .filter(m =>
                            m.things.some(
                                t =>
                                    t.type === type &&
                                    (t.flags & MULTIPLAYER_ONLY) === 0 &&
                                    (t.flags & g.bit) !== 0,
                            ),
                        )
                        .map(m => m.name),
                ),
        ),
    );
}

/* `E1M1–E1M3, E1M5`: runs of the campaign's consecutive levels */
function runsOf(order: readonly string[], present: ReadonlySet<string>): string {
    const runs: string[] = [];
    let start: string | undefined;
    let last: string | undefined;
    const close = () => {
        if (start === undefined || last === undefined) return;
        runs.push(start === last ? start : `${start}–${last}`);
        start = undefined;
    };
    for (const name of order) {
        if (present.has(name)) {
            start ??= name;
            last = name;
        } else close();
    }
    close();
    return runs.join(', ');
}

/**
 * One skill group's levels as a line: the runs of levels, each campaign's under its title when
 * there are several; "None" for none; a count when the runs don't fit in `lineChars`.
 */
export function levelsText(
    campaigns: readonly BestiaryCampaign[],
    perCampaign: readonly ReadonlySet<string>[],
    lineChars = WHERE_LINE_CHARS,
): string {
    const parts = campaigns.flatMap((c, i) => {
        const present = perCampaign[i] ?? new Set<string>();
        if (present.size === 0) return [];
        const runs = runsOf(
            c.maps.map(m => m.name),
            present,
        );
        return [{ title: c.title, runs, count: present.size }];
    });
    if (parts.length === 0) return 'None';
    const text =
        parts.length === 1 && campaigns.length === 1
            ? (parts[0]?.runs ?? '')
            : parts.map(p => `${p.title}: ${p.runs}`).join('; ');
    if (text.length <= lineChars) return text;
    const count = parts.reduce((n, p) => n + p.count, 0);
    return parts.length === 1 ? `${count} levels` : `${count} levels in ${parts.length} campaigns`;
}

/*
 * The card's Where: every level any skill places it on, then, for a skill group that leaves some
 * of those out, a line naming only those ("Not on skill 3: E1M4"): the differences are said once,
 * not found by comparing three lists.
 */
function levelLines(campaigns: readonly BestiaryCampaign[], placed: Set<string>[][]): string[] {
    const anySkill = placed.map(groups => new Set(groups.flatMap(g => [...g])));
    const missing = SKILL_GROUPS.flatMap((g, gi) => {
        const left = placed.map((groups, ci) => {
            const on = groups[gi] ?? new Set<string>();
            return new Set([...(anySkill[ci] ?? [])].filter(name => !on.has(name)));
        });
        const head = `${g.label}: `;
        return left.some(s => s.size > 0)
            ? [head + levelsText(campaigns, left, WHERE_LINE_CHARS - head.length)]
            : [];
    });
    return [levelsText(campaigns, anySkill), ...missing];
}

/* `8, the usual pace`, `16, 2× the usual pace`; one that never moves says so */
function speedText(speed: number): string {
    if (speed === 0) return 'Never moves';
    if (speed === USUAL_SPEED) return `${speed}, the usual pace`;
    return `${speed}, ${Number((speed / USUAL_SPEED).toFixed(1))}× the usual pace`;
}

const painChanceText = (m: Monster) =>
    `${Math.round((m.painChance / PAIN_CHANCE_OUT_OF) * PERCENT)}%`;

function factsOf(
    m: Monster,
    name: string,
    key: string,
    names: GameNames,
    where: string[],
): ActorFacts {
    const drop = dropName(m, names);
    return {
        name,
        picture: key,
        where,
        hp: m.hp,
        stats: [
            { label: 'Speed', value: speedText(m.speed) },
            { label: 'Pain chance', value: painChanceText(m) },
        ],
        ...(drop ? { drops: [{ item: drop }] } : {}),
        tip: m.tip,
        ...(m.boss ? { filters: { [KIND_FILTER]: [BOSS_CHOICE] } } : {}),
    };
}

function scaleUp(img: Rgba, by: number): Rgba {
    const width = img.width * by;
    const height = img.height * by;
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = (Math.floor(y / by) * img.width + Math.floor(x / by)) * 4;
            pixels.set(img.pixels.subarray(from, from + 4), (y * width + x) * 4);
        }
    }
    return { width, height, pixels };
}

/* its sprite from the first campaign that places it; a placed monster with no sprite is a WAD
 * set the engine couldn't run either */
function pictureOf(
    m: Monster,
    campaigns: readonly BestiaryCampaign[],
    placed: Set<string>[][],
): Rgba {
    const at = placed.findIndex(groups => groups.some(g => g.size > 0));
    const img = findFrontFrame(campaigns[at]?.wads ?? [], m.sprite);
    if (!img)
        throw new Error(`no WAD in these files has a front frame of ${m.sprite} (type ${m.type})`);
    return scaleUp(img, PICTURE_SCALE);
}

interface Placed {
    monster: Monster;
    placed: Set<string>[][];
}

function placedMonsters(campaigns: readonly BestiaryCampaign[]): Placed[] {
    return MONSTERS.flatMap(monster => {
        const placed = placements(campaigns, monster.type);
        return placed.some(groups => groups.some(g => g.size > 0)) ? [{ monster, placed }] : [];
    });
}

/** What the list leaves out of these levels: a note for each placed type the game names nothing. */
export function bestiaryNotes(campaigns: readonly BestiaryCampaign[], names: GameNames): string[] {
    return placedMonsters(campaigns).flatMap(({ monster }) =>
        monsterName(monster, names) === undefined
            ? [
                  `Freedoom names no monster for thing type ${monster.type}: Ref's monsters leave it out`,
              ]
            : [],
    );
}

/** The notes file and each monster's picture, under its actor key. */
export function buildBestiary(
    campaigns: readonly BestiaryCampaign[],
    names: GameNames,
): AssetOutput[] {
    const actors: Record<string, ActorFacts> = {};
    const pictures: AssetOutput[] = [];
    for (const { monster, placed } of placedMonsters(campaigns)) {
        const name = monsterName(monster, names);
        if (name === undefined) continue;
        const key = actorLabelToSlug(name);
        actors[key] = factsOf(monster, name, key, names, levelLines(campaigns, placed));
        const img = pictureOf(monster, campaigns, placed);
        pictures.push({
            kind: 'image',
            id: key,
            purpose: 'actor',
            width: img.width,
            height: img.height,
            pixels: img.pixels,
        });
    }
    return [{ kind: 'notes', id: BESTIARY_ASSET, json: JSON.stringify({ actors }) }, ...pictures];
}
