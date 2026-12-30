import type { Manual, ReferenceEntry, ReferenceSection } from '@mabelguide/sdk';
import { DOOM_BACKSTORY, DOOM_HOW_TO_PLAY, type DoomManualEntry } from './manual-text.js';
import { MONSTERS_SECTION_ID } from './monsters.js';
import { ON_SCREEN_CALLOUTS, ON_SCREEN_PICTURE } from './on-screen-text.js';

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

/**
 * Ref's pages, in the order Castlevania's go (DOOMREF-06): each section above and the monsters
 * have one, as text on no page would be lost.
 */
export const DOOM_MANUAL_PAGES: Manual = {
    sections: [
        { id: 'story', title: 'Story', kind: 'story', ref: 'backstory' },
        {
            id: 'on_screen',
            title: 'On screen',
            kind: 'onScreen',
            picture: ON_SCREEN_PICTURE,
            callouts: ON_SCREEN_CALLOUTS,
        },
        { id: 'how_to_play', title: 'How to play', kind: 'items', ref: 'how_to_play' },
        { id: 'monsters', title: 'Monsters', kind: 'bestiary', ref: MONSTERS_SECTION_ID },
    ],
};
