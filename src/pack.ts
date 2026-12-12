import type { GamePack, GameState, StatusStripView } from '@gameslate/sdk';
import { readCounter, themeFromSeeds } from '@gameslate/sdk';
import { catalogue } from './catalogue.js';
import { DOOM_SKILL_LABELS, DOOM_SKILLS } from './decode.js';
import { mapNameOf } from './campaigns.js';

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

function statusStrip(state: GameState): StatusStripView | null {
    const kills = ratio(state, 'kills');
    if (kills === undefined) return null;
    const seconds = readCounter(state, 'levelSeconds');
    const parts = [
        `K ${kills}`,
        `I ${ratio(state, 'items') ?? '?'}`,
        `S ${ratio(state, 'secrets') ?? '?'}`,
    ];
    return {
        label: mapNameOf(state.locationId),
        detail: parts.join(' · '),
        ...(seconds !== undefined ? { right: clock(seconds) } : {}),
    };
}

function describeState(state: GameState): string[] {
    const facts: string[] = [];
    const skill = DOOM_SKILLS.find(s => s === state.difficulty);
    if (skill) facts.push(`playing on ${DOOM_SKILL_LABELS[skill]}`);
    for (const id of ['kills', 'items', 'secrets']) {
        const r = ratio(state, id);
        if (r) facts.push(`${r} ${id} this level`);
    }
    const health = readCounter(state, 'health');
    const armor = readCounter(state, 'armor');
    if (health !== undefined) facts.push(`${health}% health, ${armor ?? 0}% armor`);
    return facts;
}

/* the status bar's grey-brown, near-black hell skies and the menu's gold lettering; picked by
 * eye from Doom's screens, not sampled: resample from a screenshot if they read off */
const DOOM_BASE = '#140f0d';
const seededTheme = themeFromSeeds({
    base: DOOM_BASE,
    accent: '#d9a441',
    page: ['#6e6252', '#433a31'],
});

const pack: GamePack = {
    /* the bar sits flush on the base, not 3% lighter: the current tab's plate is a 13% tint of the
     * page's top, and this dim a page (any lighter and its light lettering drops under 4.5:1)
     * stands only 1.04:1 off a lifted bar, where the core's SHELL-16 wants 1.08 */
    theme: { ...seededTheme, colors: { ...seededTheme.colors, panelBg: DOOM_BASE } },
    id: 'doom',
    title: 'Doom',
    catalogue,
    /* Doom's player is 56 units tall: roughly 32 map units per metre */
    world: { unitsPerMeter: 32, northIsPositiveZ: true },
    describeState,
    ui: { statusStrip },
};

export default pack;
