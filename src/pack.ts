import type { GamePack, GameState, StatusStripView } from '@mabelguide/sdk';
import { mixColours, readCounter, themeFromSeeds } from '@mabelguide/sdk';
import { catalogue } from './catalogue.js';
import { ATTRACT_DEMO_FLAG, mapNameOf } from './campaigns.js';
import { findSkillLabel } from './names.js';
import { levelRecordsView, recordFacts } from './records.js';

/*
 * Doom / Doom II through dsda-doom (source.ts). The status strip is the automap's level stats:
 * kills, items and secrets against the level totals, and the level time.
 */
function ratio(state: GameState, id: string): string | undefined {
    const have = readCounter(state, id);
    const total = readCounter(state, `${id}Total`);
    return have === undefined || total === undefined ? undefined : `${have}/${total}`;
}

function clock(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/* the automap's three level stats, spelled out where the strip has room and as K, I, S on a
 * narrow one; a ratio not read is left out, since the strip can't draw the unknown mark */
const STRIP_STATS = [
    { id: 'kills', label: 'Kills', short: 'K' },
    { id: 'items', label: 'Items', short: 'I' },
    { id: 'secrets', label: 'Secrets', short: 'S' },
] as const;

/* the strip's words while an attract demo plays a level: the map is the demo's (DOOM-12) */
const WATCHING_DEMO = "Watching the game's demo";

const isAttractDemo = (state: GameState) => state.flags[ATTRACT_DEMO_FLAG] === true;

function statusStrip(state: GameState): StatusStripView | null {
    if (isAttractDemo(state)) return { label: mapNameOf(state.locationId), detail: WATCHING_DEMO };
    if (ratio(state, 'kills') === undefined) return null;
    const read = STRIP_STATS.flatMap(s => {
        const r = ratio(state, s.id);
        return r === undefined ? [] : [{ ...s, ratio: r }];
    });
    const seconds = readCounter(state, 'levelSeconds');
    return {
        label: mapNameOf(state.locationId),
        detail: read.map(s => `${s.label} ${s.ratio}`).join(' · '),
        detailShort: read.map(s => `${s.short} ${s.ratio}`).join(' · '),
        ...(seconds !== undefined ? { right: clock(seconds) } : {}),
    };
}

function describeState(state: GameState): string[] {
    /* the demo's marine isn't the player: the AI is told so, and told nothing it reads */
    if (isAttractDemo(state)) {
        const map = mapNameOf(state.locationId);
        return [`a demo of the game is playing ${map}; the player isn't playing`];
    }
    const facts: string[] = [];
    /* the skill as the game being played names it (names.ts, DOOM-18) */
    const skill = state.difficulty === undefined ? undefined : findSkillLabel(state.difficulty);
    if (skill) facts.push(`playing on ${skill}`);
    for (const { id } of STRIP_STATS) {
        const r = ratio(state, id);
        if (r) facts.push(`${r} ${id} this level`);
    }
    /* each figure only when read: an unread armour is not 0% (fail-loud.md, DOOM-06) */
    const health = readCounter(state, 'health');
    const armor = readCounter(state, 'armor');
    if (health !== undefined) facts.push(`${health}% health`);
    if (armor !== undefined) facts.push(`${armor}% armor`);
    return [...facts, ...recordFacts(state)];
}

/* the status bar's grey-brown, near-black hell skies and the menu's gold lettering; picked by
 * eye from Doom's screens, not sampled: resample from a screenshot if they read off */
const DOOM_BASE = '#140f0d';
const DOOM_PAGE_TOP = '#6e6252';
const seededTheme = themeFromSeeds({
    base: DOOM_BASE,
    accent: '#d9a441',
    page: [DOOM_PAGE_TOP, '#433a31'],
});
/* the pickups' pictures (icons.ts) stood 2.3:1 on the dark surface (DOOM-10, icons.test.ts
 * measures them): their slots are the page's stone lit 55% of the way to white, as Doom 64's
 * are, with the names on them in the base */
const DOOM_SLOT_BG = mixColours(DOOM_PAGE_TOP, '#ffffff', 0.55);

const pack: GamePack = {
    /* the bar sits flush on the base, not 3% lighter: the current tab's plate is a 13% tint of the
     * page's top, and this dim a page (any lighter and its light lettering drops under 4.5:1)
     * stands only 1.04:1 off a lifted bar, where the core's SHELL-16 wants 1.08 */
    theme: {
        ...seededTheme,
        colors: {
            ...seededTheme.colors,
            panelBg: DOOM_BASE,
            slotBg: DOOM_SLOT_BG,
            slotInk: DOOM_BASE,
        },
    },
    id: 'doom',
    title: 'Doom',
    catalogue,
    /* Doom's player is 56 units tall: roughly 32 map units per metre */
    world: { unitsPerMeter: 32, northIsPositiveZ: true },
    describeState,
    ui: { statusStrip, timelines: levelRecordsView },
};

export default pack;
