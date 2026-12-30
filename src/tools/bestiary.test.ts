import { actorFilterEntryProblems, ActorNotesFileSchema, type AssetOutput } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from '../catalogue.js';
import { BESTIARY_ASSET, BESTIARY_NOTES_FILE } from '../monsters.js';
import {
    bestiaryNotes,
    buildBestiary,
    levelsText,
    type BestiaryCampaign,
} from './bestiary.js';
import type { Thing } from './level.js';
import { buildWad, pictureLump, spriteLumps } from './synthetic-wad.js';
import { readWad } from './wad.js';

const PLAYPAL = { name: 'PLAYPAL', data: Buffer.alloc(768, 0x80) };
const EASY = 0x1;
const MEDIUM = 0x2;
const HARD = 0x4;
const ALL_SKILLS = EASY | MEDIUM | HARD;
const MULTIPLAYER_ONLY = 0x10;

const thing = (type: number, flags = ALL_SKILLS): Thing => ({ x: 0, y: 0, angle: 0, type, flags });

/* an IWAD with every sprite these tests' monsters need, each a front frame */
const SPRITES = ['TROOA1', 'POSSA1', 'SARGA1', 'CYBRA1', 'KEENA0', 'SKELA1D1'];
const iwad = (sprites = SPRITES) =>
    readWad(buildWad([PLAYPAL, ...spriteLumps(sprites)], 'IWAD'), 'test.wad');

function campaign(maps: Record<string, Thing[]>, title = 'Test', wads = [iwad()]): BestiaryCampaign {
    return {
        title,
        wads,
        maps: Object.entries(maps).map(([name, things]) => ({ name, things })),
    };
}

function notesOf(out: AssetOutput[]) {
    const notes = out.find(o => o.kind === 'notes');
    if (notes?.kind !== 'notes') throw new Error('no notes output');
    return ActorNotesFileSchema.parse(JSON.parse(notes.json)).actors;
}

const stat = (facts: { stats?: { label: string; value: string }[] } | undefined, label: string) =>
    facts?.stats?.find(s => s.label === label)?.value;

describe('DOOM-17: Ref lists the monsters the levels place', () => {
    const levels = campaign({
        E1M1: [thing(3001), thing(3004), thing(2001)],
        E1M2: [thing(3001), thing(16, MULTIPLAYER_ONLY | ALL_SKILLS)],
        E1M3: [thing(3002, 0)],
    });

    it("names one entry per kind placed on a single-player skill, in the cast's order", () => {
        const actors = notesOf(buildBestiary([levels], 'doom'));
        expect(Object.keys(actors)).toEqual(['zombieman', 'imp']);
        expect(actors.imp?.name).toBe('Imp');
    });

    /* the game keeps no record of meeting one: the list waits for the Everything level */
    it('says of no entry when it was met', () => {
        const actors = notesOf(buildBestiary([levels], 'doom'));
        expect(Object.values(actors).every(a => a.seenWhen === undefined)).toBe(true);
    });

    it("draws a monster from the first campaign that places it", () => {
        const first = campaign({ MAP01: [thing(3004)] }, 'A', [iwad(['POSSA1'])]);
        const second = campaign({ MAP01: [thing(3001)] }, 'B', [iwad(['XXXXA1', 'TROOA1'])]);
        const img = buildBestiary([first, second], 'doom').find(o => o.id === 'imp');
        if (img?.kind !== 'image') throw new Error('no picture');
        /* spriteLumps draws its second sprite 3 x 4 */
        expect([img.width, img.height]).toEqual([6, 8]);
    });

    it("names Freedoom's monsters by Freedoom's names, never Doom's", () => {
        const actors = notesOf(buildBestiary([levels], 'freedoom'));
        expect(Object.values(actors).map(a => a.name)).toEqual(['Zombie', 'Serpentipede']);
        expect(JSON.stringify(actors)).not.toMatch(/"Imp"|Zombieman|"Clip"/);
    });

    it("gives the engine's numbers, its drop as the game names it and our tip", () => {
        const doom = notesOf(buildBestiary([levels], 'doom'));
        expect(doom.zombieman).toMatchObject({ hp: 20, drops: [{ item: 'Clip' }] });
        expect(stat(doom.zombieman, 'Speed')).toBe('8, the usual pace');
        expect(stat(doom.zombieman, 'Pain chance')).toBe('78%');
        /* the tip is the card's Tip, never a stats row (QUEST-13) */
        expect(doom.zombieman?.tip).toMatch(/\w/);
        expect(stat(doom.zombieman, 'Tip')).toBeUndefined();
        expect(doom.imp?.drops).toBeUndefined();
        expect(notesOf(buildBestiary([levels], 'freedoom')).zombie?.drops).toEqual([
            { item: 'Bullets' },
        ]);
    });

    it('builds each picture under its key, as an actor picture twice the sprite', () => {
        const out = buildBestiary([levels], 'freedoom');
        const actors = notesOf(out);
        const pictures = out.filter(o => o.kind === 'image');
        expect(pictures.map(p => p.id)).toEqual(['zombie', 'serpentipede']);
        expect(Object.values(actors).map(a => a.picture)).toEqual(['zombie', 'serpentipede']);
        const imp = pictures[1];
        if (imp?.kind !== 'image') throw new Error('no picture');
        /* spriteLumps draws its first sprite 2 x 3 */
        expect(imp).toMatchObject({ purpose: 'actor', width: 4, height: 6 });
        expect(imp.encoding).toBeUndefined();
    });

    it("draws a front frame kept only as a lump's mirrored pair, mirrored", () => {
        /* a sprite 2 wide whose left column is index 1 and right column index 2 */
        const lump = pictureLump(2, 1, 1);
        /* the second column's pixel: after the 16-byte head and the first column's 6 bytes */
        lump[16 + 6 + 3] = 2;
        const palette = Buffer.alloc(768);
        palette[3] = 10;
        palette[6] = 20;
        const withPalette = readWad(
            buildWad(
                [
                    { name: 'PLAYPAL', data: palette },
                    { name: 'S_START' },
                    { name: 'TROOB1A1', data: lump },
                    { name: 'S_END' },
                ],
                'IWAD',
            ),
            'mirror.wad',
        );
        const out = buildBestiary([campaign({ E1M1: [thing(3001)] }, 'T', [withPalette])], 'doom');
        const img = out.find(o => o.kind === 'image');
        if (img?.kind !== 'image') throw new Error('no picture');
        /* mirrored: the right column's colour comes first */
        expect([img.pixels[0], img.pixels[4 * 2]]).toEqual([20, 10]);
    });

    it('stops, naming the sprite, when no WAD draws a placed monster', () => {
        const bare = campaign({ E1M1: [thing(3001)] }, 'T', [iwad(['POSSA1'])]);
        expect(() => buildBestiary([bare], 'doom')).toThrow(/TROO/);
    });

    it('notes a placed monster the game names nothing, and leaves it out', () => {
        const keen = campaign({ MAP01: [thing(72), thing(3001)] });
        expect(bestiaryNotes([keen], 'freedoom')).toEqual([
            "Freedoom names no monster for thing type 72: Ref's monsters leave it out",
        ]);
        expect(bestiaryNotes([keen], 'doom')).toEqual([]);
        expect(Object.keys(notesOf(buildBestiary([keen], 'freedoom')))).toEqual(['serpentipede']);
        expect(Object.keys(notesOf(buildBestiary([keen], 'doom')))).toEqual([
            'imp',
            'commander_keen',
        ]);
    });
});

describe("DOOM-17, DOOM-20: the levels a monster is on, by skill, as its card's Where", () => {
    const levelStats = (facts: { where?: string[]; stats?: { label: string }[] } | undefined) => {
        /* in where, never in stats */
        expect(facts?.stats?.map(s => s.label)).toEqual(['Speed', 'Pain chance']);
        return facts?.where;
    };

    it('gives one Levels line when every skill places it alike', () => {
        const c = campaign({ E1M1: [thing(3001)], E1M2: [], E1M3: [thing(3001)] });
        expect(levelStats(notesOf(buildBestiary([c], 'doom')).imp)).toEqual([
            'E1M1, E1M3',
        ]);
    });

    it('names the levels a skill group leaves out, once, after every level it is on', () => {
        const c = campaign({
            MAP01: [thing(3001, EASY | MEDIUM)],
            MAP02: [thing(3001, HARD)],
            MAP03: [thing(3001, HARD)],
            MAP04: [thing(3004, HARD)],
        });
        const actors = notesOf(buildBestiary([c], 'doom'));
        expect(levelStats(actors.imp)).toEqual([
            'MAP01–MAP03',
            'Not on skills 1–2: MAP02–MAP03',
            'Not on skill 3: MAP02–MAP03',
            'Not on skills 4–5: MAP01',
        ]);
        expect(levelStats(actors.zombieman)).toEqual([
            'MAP04',
            'Not on skills 1–2: MAP04',
            'Not on skill 3: MAP04',
        ]);
    });

    it('tells a speed against the usual pace', () => {
        const c = campaign({ E1M1: [thing(16), thing(72)] }, 'T');
        const actors = notesOf(buildBestiary([c], 'doom'));
        expect(stat(actors.cyberdemon, 'Speed')).toBe('16, 2× the usual pace');
        expect(stat(actors.commander_keen, 'Speed')).toBe('Never moves');
    });

    it("joins a campaign's consecutive levels into runs, in the campaign's order", () => {
        const c = campaign({ E1M1: [], E1M2: [], E1M3: [], E1M4: [], E2M1: [] });
        expect(levelsText([c], [new Set(['E1M1', 'E1M2', 'E1M3', 'E2M1'])])).toBe(
            'E1M1–E1M3, E2M1',
        );
    });

    it("names each campaign's levels under its title when there are several", () => {
        const a = campaign({ MAP01: [], MAP02: [] }, 'Doom II');
        const b = campaign({ MAP01: [] }, 'TNT');
        expect(levelsText([a, b], [new Set(['MAP02']), new Set(['MAP01'])])).toBe(
            'Doom II: MAP02; TNT: MAP01',
        );
        expect(levelsText([a, b], [new Set(), new Set(['MAP01'])])).toBe('TNT: MAP01');
        expect(levelsText([a, b], [new Set(), new Set()])).toBe('None');
    });

    it("counts the levels when their runs don't fit in a Where line (400 characters)", () => {
        const names = Array.from({ length: 128 }, (_, i) => `MAP${String(i + 1).padStart(3, '0')}`);
        const c = campaign(Object.fromEntries(names.map(n => [n, []])));
        const every2nd = new Set(names.filter((_, i) => i % 2 === 0));
        expect(levelsText([c], [every2nd])).toBe('64 levels');
        const d = campaign(Object.fromEntries(names.map(n => [n, []])), 'Other');
        expect(levelsText([c, d], [every2nd, every2nd])).toBe('128 levels in 2 campaigns');
        /* 16 runs fit a Where line now, where 80 characters (a stats value) held only about 9 */
        const few = new Set(names.slice(0, 32).filter((_, i) => i % 2 === 0));
        expect(levelsText([c], [few])).toMatch(/^MAP001, MAP003, .*MAP031$/);
    });

    it("keeps a skill group's line, its label included, within a Where line", () => {
        const names = Array.from({ length: 98 }, (_, i) => `MAP${String(i + 1).padStart(3, '0')}`);
        /* every 2nd map leaves it off skills 1-2: 49 runs of one, 390 characters, which fit a
         * line alone but not after "Not on skills 1–2: " */
        const c = campaign(
            Object.fromEntries(
                names.map((n, i) => [n, [thing(3001, i % 2 === 0 ? ALL_SKILLS : MEDIUM | HARD)]]),
            ),
        );
        const where = notesOf(buildBestiary([c], 'doom')).imp?.where ?? [];
        expect(where).toEqual(['MAP001–MAP098', 'Not on skills 1–2: 49 levels']);
    });
});

describe('DOOM-17: the catalogue draws the built file as Ref', () => {
    it("names the notes output's file and a Monsters section", () => {
        expect(BESTIARY_NOTES_FILE).toBe(`notes/${BESTIARY_ASSET}.json`);
        expect(catalogue.actorNotes).toMatchObject({
            file: BESTIARY_NOTES_FILE,
            reference: { id: 'monsters', title: 'Monsters' },
        });
    });

    it("DOOM-34: narrows the list to the bosses, whichever game's names it has", () => {
        const levels = campaign(
            { E1M8: [thing(3003), thing(3001), thing(69)], E2M8: [thing(16)] },
            'T',
            [iwad(['BOSSA1', 'TROOA1', 'BOS2A1', 'CYBRA1'])],
        );
        const filters = catalogue.actorNotes?.reference?.filters;
        expect(filters?.map(f => [f.label, f.choices.map(c => c.label)])).toEqual([
            ['Kind', ['Bosses']],
        ]);
        for (const [names, bosses] of [
            ['doom', ['Baron of Hell', 'Cyberdemon']],
            ['freedoom', ['Pain Lord', 'Assault Tripod']],
        ] as const) {
            const actors = notesOf(buildBestiary([levels], names));
            expect(actorFilterEntryProblems(filters, { actors })).toEqual([]);
            const narrowed = Object.values(actors).filter(a => a.filters?.kind?.includes('boss'));
            expect(narrowed.map(a => a.name)).toEqual(bosses);
        }
    });

    it('DOOM-20: says the names are safe, as the manuals name every monster', () => {
        expect(catalogue.actorNotes?.reference?.namesSafe).toBe(true);
    });
});
