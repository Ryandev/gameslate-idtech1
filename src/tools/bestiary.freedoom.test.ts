import fs from 'node:fs';
import path from 'node:path';
import { ActorNotesFileSchema, type AssetOutput, type InputFile } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { dropName, findMonster, MONSTERS, monsterName } from '../monsters.js';
import { doomAssetExtractor } from './assets.js';
import { parseThings } from './level.js';
import { mergeMaps, readWad } from './wad.js';

/*
 * DOOM-17 on Freedoom's own IWADs (BSD): Ref's monsters as the extractor builds them, checked
 * against the WAD's own THINGS and its cast strings at test time, with no count or level written
 * here. Skipped unless GAMESLATE_FREEDOOM1_WAD names freedoom1.wad (the demo page's IWAD); Phase 2
 * runs too when FREEDOOM2_WAD names it (`yarn golden` fetches it).
 */
const PHASE_1 = process.env.GAMESLATE_FREEDOOM1_WAD;
const PHASE_2 = process.env.FREEDOOM2_WAD;
const WADS = [PHASE_1, PHASE_2].filter((f): f is string => Boolean(f));

const SINGLE_PLAYER_SKILLS = 0x7;
const MULTIPLAYER_ONLY = 0x10;
/* a slow build: every map's THINGS and every sprite of a 28 MB IWAD; not a budget */
const BUILD_TIMEOUT_MS = 120_000;

function inputFor(file: string): InputFile {
    const bytes = fs.readFileSync(file);
    return { name: path.basename(file), size: bytes.length, read: (o, l) => bytes.subarray(o, o + l) };
}

/* the monster types the WAD's maps place on a single-player skill, read here on their own */
function placedTypes(file: string): Set<number> {
    const wad = readWad(fs.readFileSync(file), path.basename(file));
    return new Set(
        mergeMaps([wad]).flatMap(m =>
            parseThings(m)
                .filter(t => (t.flags & MULTIPLAYER_ONLY) === 0 && (t.flags & SINGLE_PLAYER_SKILLS) !== 0)
                .flatMap(t => (findMonster(t.type) ? [t.type] : [])),
        ),
    );
}

/* the strings in the IWAD's DEHACKED patch (`CC_IMP = serpentipede`) */
function dehackedStrings(file: string): Map<string, string> {
    const wad = readWad(fs.readFileSync(file), path.basename(file));
    const patch = wad.lumps.find(l => l.name === 'DEHACKED');
    if (!patch) throw new Error(`${file} has no DEHACKED lump`);
    const text = new TextDecoder('latin1').decode(patch.data.data);
    return new Map(
        [...text.matchAll(/^([A-Z][A-Z0-9_]+)\s*=\s*(.+?)\s*$/gm)].flatMap(m =>
            m[1] && m[2] ? [[m[1], m[2]] as const] : [],
        ),
    );
}

/* the cast call's string for each type (the engine's castorder, f_finale.c); the Spectre and
 * the secret levels' guests aren't in the cast */
const CAST_BY_TYPE: ReadonlyMap<number, string> = new Map([
    [3004, 'CC_ZOMBIE'],
    [9, 'CC_SHOTGUN'],
    [65, 'CC_HEAVY'],
    [3001, 'CC_IMP'],
    [3002, 'CC_DEMON'],
    [3006, 'CC_LOST'],
    [3005, 'CC_CACO'],
    [69, 'CC_HELL'],
    [3003, 'CC_BARON'],
    [68, 'CC_ARACH'],
    [71, 'CC_PAIN'],
    [66, 'CC_REVEN'],
    [67, 'CC_MANCU'],
    [64, 'CC_ARCH'],
    [7, 'CC_SPIDER'],
    [16, 'CC_CYBER'],
]);

const titleCase = (s: string) => s.replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase());

describe.skipIf(WADS.length === 0)("DOOM-17: Ref's monsters from Freedoom's IWADs", () => {
    describe.each(WADS)('%s', file => {
        const build = (() => {
            let out: AssetOutput[] | undefined;
            return () => (out ??= doomAssetExtractor().buildAsset('enemies.files', [inputFor(file)]));
        })();
        const actorsOf = () => {
            const notes = build().find(o => o.kind === 'notes');
            if (notes?.kind !== 'notes') throw new Error('no notes output');
            return ActorNotesFileSchema.parse(JSON.parse(notes.json)).actors;
        };

        it(
            'lists every kind the maps place that Freedoom names, by its Freedoom name',
            () => {
                const expected = MONSTERS.filter(m => placedTypes(file).has(m.type)).flatMap(m => {
                    const name = monsterName(m, 'freedoom');
                    return name ? [name] : [];
                });
                expect(expected.length).toBeGreaterThan(0);
                expect(Object.values(actorsOf()).map(a => a.name)).toEqual(expected);
            },
            BUILD_TIMEOUT_MS,
        );

        it("shows none of Doom's names anywhere", () => {
            const json = JSON.stringify(actorsOf());
            for (const m of MONSTERS) {
                if (m.names.freedoom === m.names.doom) continue;
                expect(json, m.names.doom).not.toContain(`"${m.names.doom}"`);
            }
            for (const doomDrop of ['"Clip"', '"Chaingun"']) expect(json).not.toContain(doomDrop);
        });

        it('gives every entry its picture, drawn', () => {
            const pictures = new Map(
                build().flatMap(o => (o.kind === 'image' ? [[o.id, o] as const] : [])),
            );
            for (const [key, facts] of Object.entries(actorsOf())) {
                expect(facts.picture, key).toBe(key);
                const img = pictures.get(key);
                expect(img?.purpose, key).toBe('actor');
                expect(img?.pixels.some((v, i) => i % 4 === 3 && v !== 0), key).toBe(true);
            }
        });

        it("names each monster as the IWAD's own cast strings do", () => {
            const cast = dehackedStrings(file);
            for (const m of MONSTERS) {
                const key = CAST_BY_TYPE.get(m.type);
                if (!key) continue;
                const theirs = cast.get(key);
                expect(theirs, key).toBeDefined();
                expect(m.names.freedoom, key).toBe(titleCase(theirs ?? ''));
            }
        });

        /* the drops' own words: a weapon's pickup tag, and the clip's pickup message */
        it("names each drop as the IWAD's own strings do", () => {
            const strings = dehackedStrings(file);
            const drop = (type: number) => {
                const m = findMonster(type);
                return (m && dropName(m, 'freedoom'))?.toLowerCase();
            };
            expect(drop(9)).toBe(strings.get('TAG_SHOTGUN')?.toLowerCase());
            expect(drop(65)).toBe(strings.get('TAG_CHAINGUN')?.toLowerCase());
            expect(strings.get('GOTCLIP')?.toLowerCase()).toContain(drop(3004));
        });

        it("notes each placed kind Freedoom names nothing, and lists none of them", () => {
            const unnamed = MONSTERS.filter(
                m => placedTypes(file).has(m.type) && monsterName(m, 'freedoom') === undefined,
            );
            const { notes } = doomAssetExtractor().listAssets([inputFor(file)], 'files');
            for (const m of unnamed) {
                expect(notes).toContain(
                    `Freedoom names no monster for thing type ${m.type}: Ref's monsters leave it out`,
                );
            }
            const names = Object.values(actorsOf()).map(a => a.name);
            for (const m of unnamed) expect(names).not.toContain(m.names.doom);
        }, BUILD_TIMEOUT_MS);
    });
});
