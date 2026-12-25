import type { ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { DOOM_BACKSTORY, DOOM_HOW_TO_PLAY, type DoomManualEntry } from './manual-text.js';

/*
 * Ref read like the game's manual (the maintainer's Ref trial, 2026-12-21): the Backstory and How
 * to Play, all shown from the start, before the Monsters section the player's WADs build
 * (DOOM-17). The text is manual-text.ts.
 *
 * There is no Story So Far (DOOMREF-02): the pack reads only the level being played, no save,
 * and a part opened by the live level (`at`) would close again on the title. So the Backstory
 * tells the first Doom's setup and stops at the base's door; the later games' setups, which open
 * where an earlier game ends, are left out with the story (README, Limitations).
 */

function entryOf(prefix: string, e: DoomManualEntry): ReferenceEntry {
    return {
        id: `${prefix}_${e.id}`,
        title: e.title,
        ...(e.summary ? { summary: e.summary } : {}),
        ...(e.rows ? { rows: e.rows.map(r => ({ ...r })) } : {}),
        ...(e.notes ? { notes: [...e.notes] } : {}),
        ...(e.when ? { when: e.when } : {}),
    };
}

/** The manual's sections, in the order a manual reads. */
export const DOOM_MANUAL: ReferenceSection[] = [
    {
        id: 'backstory',
        title: 'Backstory',
        intro: 'How the first Doom begins, before your first step inside.',
        entries: DOOM_BACKSTORY.map(e => entryOf('backstory', e)),
    },
    {
        id: 'how_to_play',
        title: 'How to Play',
        intro: 'Things go by the names your game gives them: Doom’s, or Freedoom’s.',
        entries: DOOM_HOW_TO_PLAY.map(e => entryOf('how', e)),
    },
];
