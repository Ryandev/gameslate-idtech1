import { describe, expect, it } from 'vitest';
import { createPackViewContext, type GameState } from '@mabelguide/sdk';
import { rawSnapshot } from './decode-fixture.js';
import { decodeDoomSnapshot } from './decode.js';
import { fakeDoom, setMapStats } from './fake-dsda.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import pack from './pack.js';
import { levelRecordsView, type LevelRecord } from './records.js';
import { doomPlugin } from './source.js';

/* a level never finished, as the engine makes it */
const UNPLAYED = {
    skill: 0,
    exits: 0,
    kills: 0,
    items: 0,
    secrets: 0,
    maxKills: -1,
    maxItems: -1,
    maxSecrets: -1,
};
const FULL = { skill: 4, exits: 2, kills: 30, items: 7, secrets: 3, maxKills: 30, maxItems: 7, maxSecrets: 3 };
const record = (map: string, over: Partial<LevelRecord> = {}): LevelRecord => ({
    map,
    ...UNPLAYED,
    ...over,
});
/* the fixture's player is in E1M3 */
const stateWith = (records: LevelRecord[], over = {}): GameState =>
    decodeDoomSnapshot(rawSnapshot({ records, ...over }));
const entriesOf = (state: GameState) => levelRecordsView(state)[0]?.entries ?? [];

describe("DOOM-24: the player's best on each level", () => {
    it('reads the table dsda-doom keeps, each number from its own place', () => {
        const mem = fakeDoom();
        setMapStats(mem, [
            {
                lump: 'E1M1',
                ints: [
                    [O.mapStats.bestSkill, 4],
                    [O.mapStats.totalExits, 11],
                    [O.mapStats.bestKills, 21],
                    [O.mapStats.bestItems, 22],
                    [O.mapStats.bestSecrets, 23],
                    [O.mapStats.maxKills, 31],
                    [O.mapStats.maxItems, 32],
                    [O.mapStats.maxSecrets, 33],
                ],
            },
            /* eight letters: no NUL ends the name */
            { lump: 'longname' },
        ]);
        expect(doomPlugin.createSession(mem.memory())?.poll()?.counters).toMatchObject({
            'record.E1M1.skill': 4,
            'record.E1M1.exits': 11,
            'record.E1M1.kills': 21,
            'record.E1M1.killsTotal': 31,
            'record.E1M1.items': 22,
            'record.E1M1.itemsTotal': 32,
            'record.E1M1.secrets': 23,
            'record.E1M1.secretsTotal': 33,
            'record.LONGNAME.exits': 0,
        });
    });

    it('streams none, and draws no list, while the engine has no table', () => {
        const state = doomPlugin.createSession(fakeDoom().memory())?.poll();
        expect(state?.counters).toBeDefined();
        expect(Object.keys(state?.counters ?? {}).filter(k => k.startsWith('record.'))).toEqual([]);
        expect(state && levelRecordsView(state)).toEqual([]);
        expect(levelRecordsView(decodeDoomSnapshot(rawSnapshot()))).toEqual([]);
    });

    it('drops the poll when the table can’t be read', () => {
        const mem = fakeDoom();
        setMapStats(mem, [{ lump: 'E1M1' }]);
        const memory = mem.memory();
        const session = doomPlugin.createSession({
            ...memory,
            read: (at, length) => (at === 0xc00000n ? null : memory.read(at, length)),
        });
        expect(session?.poll()).toBeNull();
    });

    it('lists every level, by what is done, being played, missed and still to finish', () => {
        const view = levelRecordsView(
            stateWith([
                record('E1M4'),
                record('E1M1', FULL),
                record('E1M2', { ...FULL, secrets: 1 }),
                record('E1M3', { ...FULL, skill: 3, kills: 12 }),
            ]),
        );
        expect(view).toEqual([
            {
                id: 'level_records',
                group: 'main',
                title: 'Your best on each level',
                subtitle: '3 of 4 finished, 2 short of 100%',
                entries: [
                    {
                        id: 'e1m1',
                        title: 'E1M1',
                        when: 'Kills 30/30 · Items 7/7 · Secrets 3/3',
                        detail: 'On Ultra-Violence',
                        status: 'done',
                    },
                    {
                        id: 'e1m2',
                        title: 'E1M2',
                        when: 'Kills 30/30 · Items 7/7 · Secrets 1/3',
                        detail: 'On Ultra-Violence',
                        status: 'missed',
                    },
                    {
                        id: 'e1m3',
                        title: 'E1M3',
                        when: 'Kills 12/30 · Items 7/7 · Secrets 3/3',
                        detail: 'On Hurt Me Plenty',
                        status: 'now',
                    },
                    { id: 'e1m4', title: 'E1M4', when: 'Not finished yet', status: 'later' },
                ],
            },
        ]);
    });

    it.each([-1, 301])('drops the poll on a table of %i maps, which is no table', count => {
        const mem = fakeDoom();
        setMapStats(mem, Array.from({ length: 301 }, () => ({ lump: 'E1M1' })), count);
        expect(() => doomPlugin.createSession(mem.memory())?.poll()).toThrow(
            `wad_stats holds ${count} maps`,
        );
    });

    it("names the skill as Freedoom does in Freedoom's game", () => {
        expect(entriesOf(stateWith([record('E1M1', FULL)], { names: 'freedoom' }))[0]?.detail).toBe(
            'On Extreme Carnage',
        );
    });

    it('says "now" for the level being played, though its best is full', () => {
        const playing = stateWith([record('E1M3', FULL), record('E1M4', FULL)]);
        expect(entriesOf(playing).map(e => e.status)).toEqual(['now', 'done']);
    });

    it('leaves out a kind the level has none of, which misses nothing', () => {
        const [entry] = entriesOf(stateWith([record('E1M1', { ...FULL, secrets: 0, maxSecrets: 0 })]));
        expect(entry).toMatchObject({ when: 'Kills 30/30 · Items 7/7', status: 'done' });
    });

    /* the dead come back on Nightmare, and the engine counts no kills there */
    it("never says 0 kills for a Nightmare finish, whose kills the engine doesn't keep", () => {
        const [first, later] = entriesOf(
            stateWith([
                record('E1M1', { ...FULL, skill: 5, kills: 0 }),
                record('E1M2', { ...FULL, skill: 5, kills: 9 }),
            ]),
        );
        expect(first).toMatchObject({ when: 'Items 7/7 · Secrets 3/3', status: 'done' });
        /* its row marks nothing left, and the heading doesn't call it full either */
        const nightmare = stateWith([record('E1M1', { ...FULL, skill: 5, kills: 0 })]);
        expect(levelRecordsView(nightmare)[0]?.subtitle).toBe(
            '1 of 1 finished, 0 short of 100%, 1 not fully counted by the game',
        );
        expect(later).toMatchObject({ when: 'Kills 9/30 · Items 7/7 · Secrets 3/3', status: 'missed' });
    });

    it('says only that it was finished where the engine kept no best (no monsters)', () => {
        const [entry] = entriesOf(stateWith([record('E1M1', { exits: 1 })]));
        expect(entry).toEqual({ id: 'e1m1', title: 'E1M1', when: 'Finished', status: 'done' });
    });

    it("keeps the player's own on the title and over a demo, where no level is being played", () => {
        const records = [record('E1M3', { ...FULL, kills: 12 })];
        const title = stateWith(records, { demoPlayback: 1, gamestate: 3 });
        const demo = stateWith(records, { demoPlayback: 1 });
        expect(title.locationId).toBe('title');
        expect(demo.locationId).toBe('doom.e1m3');
        for (const state of [title, demo]) {
            expect(state.phase).toBe('title');
            expect(entriesOf(state).map(e => e.status)).toEqual(['missed']);
        }
        /* nothing else of the demo's marine comes with them on the title (DOOM-02) */
        expect(Object.keys(title.counters ?? {}).every(k => k.startsWith('record.'))).toBe(true);
    });

    it('tells the AI how far the player has come', () => {
        const facts = pack.describeState?.(stateWith([record('E1M1', FULL), record('E1M2')]));
        expect(facts).toContain('levels of this campaign: 1 of 2 finished, 0 short of 100%');
        expect(pack.ui?.timelines).toBe(levelRecordsView);
    });
});

describe('DOOM-31: the levels by name, once reached', () => {
    /* made-up names, as a build of the player's own files gives them */
    const NAMES: Record<string, string> = {
        'doom.e1m1': 'E1M1: The Gatehouse',
        'doom.e1m2': 'Low Road',
        'doom.e1m3': 'level 3: Culvert',
        'doom.e1m4': 'E1M4: Weir',
        'sigil.e1m1': 'E1M1: Another Game',
    };
    const context = createPackViewContext(pack.catalogue, {}, NAMES);
    const titlesOf = (state: GameState) =>
        levelRecordsView(state, context)[0]?.entries.map(e => e.title);
    const records = [
        record('E1M1', FULL),
        record('E1M2', FULL),
        record('E1M3'),
        record('E1M4'),
        record('E1M5', FULL),
    ];

    it('names a level finished and the one being played, never one still ahead', () => {
        expect(titlesOf(stateWith(records))).toEqual([
            'E1M1: The Gatehouse',
            'E1M2: Low Road',
            'E1M3: Culvert',
            'E1M4',
            'E1M5',
        ]);
        /* nowhere else in the view either */
        expect(JSON.stringify(levelRecordsView(stateWith(records), context))).not.toContain('Weir');
    });

    it('names the level still on its tally screen', () => {
        const tally = stateWith(records, { gamestate: O.gamestate.intermission });
        expect(titlesOf(tally)?.[2]).toBe('E1M3: Culvert');
    });

    it("names the finished ones on the title and over a demo, and not the demo's level", () => {
        for (const over of [{ demoPlayback: 1, gamestate: O.gamestate.demoscreen }, { demoPlayback: 1 }])
            expect(titlesOf(stateWith(records, over))).toEqual([
                'E1M1: The Gatehouse',
                'E1M2: Low Road',
                'E1M3',
                'E1M4',
                'E1M5',
            ]);
    });

    it("takes the names of the campaign being played, never another's", () => {
        expect(titlesOf(stateWith([record('E1M1', FULL)], { campaign: 'sigil' }))).toEqual([
            'E1M1: Another Game',
        ]);
        expect(titlesOf(stateWith([record('E1M1', FULL)], { campaign: 'sigil2' }))).toEqual(['E1M1']);
    });

    it('gives the numbers before a build', () => {
        expect(entriesOf(stateWith([record('E1M1', FULL)])).map(e => e.title)).toEqual(['E1M1']);
    });

    it('says no campaign without a table of levels', () => {
        const flags = Object.keys(decodeDoomSnapshot(rawSnapshot()).flags);
        expect(flags.filter(f => f.startsWith('campaign.'))).toEqual([]);
    });
});
