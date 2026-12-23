import fs from 'node:fs';
import path from 'node:path';
import type { AssetOutput, InputFile, MapLandmark } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { catalogue } from '../catalogue.js';
import { doomNamesIn, FREEDOOM_NAMES } from '../doom-names-in.js';
import { PICKUP_NAMES, WEAPON_NAMES } from '../names.js';
import { doomAssetExtractor } from './assets.js';
import { failWithoutWadUnderGolden } from './golden-run.js';
import { readWad } from './wad.js';

/*
 * DOOM-18 on Freedoom's own IWADs (BSD): every label and sentence the extractor builds from them
 * (the Map's pins, their notes and links, the level guide's rows, Ref's monsters, the asset
 * list's notes) names no Doom thing, and every item pin is named by a Freedoom name; and the
 * names table against the IWADs' own DEHACKED strings, read at test time. Skipped unless
 * GAMESLATE_FREEDOOM1_WAD names freedoom1.wad (the demo page's IWAD); Phase 2 runs too when
 * FREEDOOM2_WAD names it (`yarn golden` fetches it).
 */
const PHASE_1 = process.env.GAMESLATE_FREEDOOM1_WAD;
const PHASE_2 = process.env.FREEDOOM2_WAD;
const WADS = [PHASE_1, PHASE_2].filter((f): f is string => Boolean(f));

failWithoutWadUnderGolden(PHASE_2);

/* a slow build: every map of a 28 MB IWAD, meshes and all; not a budget */
const BUILD_TIMEOUT_MS = 600_000;

function inputFor(file: string): InputFile {
    const bytes = fs.readFileSync(file);
    return {
        name: path.basename(file),
        size: bytes.length,
        read: (o, l) => bytes.subarray(o, o + l),
    };
}

/* the strings in the IWAD's DEHACKED patch (`TAG_SHOTGUN = pump-action shotgun`) */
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

/* each weapon's tag (the engine's weapon names, Freedoom's patch), which Freedoom's name is; the
 * Handgun has none and comes from the manual */
const WEAPON_TAGS = {
    fist: 'TAG_FIST',
    chainsaw: 'TAG_CHAINSAW',
    shotgun: 'TAG_SHOTGUN',
    super_shotgun: 'TAG_SUPERSHOTGUN',
    chaingun: 'TAG_CHAINGUN',
    rocket_launcher: 'TAG_ROCKETLAUNCHER',
    plasma_rifle: 'TAG_PLASMARIFLE',
    bfg9000: 'TAG_BFG9000',
} as const;

/* each pickup's message ("Blue passcard secured!"), which holds Freedoom's name for it */
const PICKUP_MESSAGES: ReadonlyMap<number, string> = new Map([
    [5, 'GOTBLUECARD'],
    [6, 'GOTYELWCARD'],
    [13, 'GOTREDCARD'],
    [40, 'GOTBLUESKUL'],
    [39, 'GOTYELWSKUL'],
    [38, 'GOTREDSKULL'],
    [2005, 'GOTCHAINSAW'],
    [2001, 'GOTSHOTGUN'],
    [82, 'GOTSHOTGUN2'],
    [2002, 'GOTCHAINGUN'],
    [2003, 'GOTLAUNCHER'],
    [2004, 'GOTPLASMA'],
    [2006, 'GOTBFG9000'],
    [8, 'GOTBACKPACK'],
    [2025, 'GOTSUIT'],
    [2026, 'GOTMAP'],
    [2045, 'GOTVISOR'],
    [83, 'GOTMSPHERE'],
    [2013, 'GOTSUPER'],
    [2048, 'GOTCLIPBOX'],
    [2049, 'GOTSHELLBOX'],
    [2046, 'GOTROCKBOX'],
    [17, 'GOTCELLBOX'],
    [2007, 'GOTCLIP'],
    [2008, 'GOTSHELLS'],
    [2010, 'GOTROCKET'],
]);
/* those whose message says it otherwise ("Vanguard of the gods!", "Took a health refill."): the
 * manual's tables name them */
const MANUAL_ONLY = new Set([2022, 2023, 2024, 2018, 2019, 2012, 2011, 2047, 2014, 2015]);

/* the pin categories a pickup's pin carries (catalogue.ts) */
const ITEM_CATEGORIES = new Set([
    'keys',
    'weapons',
    'powerups',
    'health',
    'armor',
    'ammo',
    'ammo_small',
    'bonuses',
]);

/* every string a notes file shows, not its keys or picture ids (`shotgun_zombie`) */
function wordsIn(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(wordsIn);
    if (value === null || typeof value !== 'object') return [];
    return Object.entries(value).flatMap(([key, v]) => (key === 'picture' ? [] : wordsIn(v)));
}

/* every sentence a pin carries for the player or the AI */
const pinTexts = (p: MapLandmark): string[] => [
    p.label,
    ...(p.context ? [p.context] : []),
    ...(p.links ?? []).map(l => l.label),
];

describe('DOOM-18: the names table against the IWADs', () => {
    it('classes every pickup as named by its message or by the manual', () => {
        expect(
            [...PICKUP_NAMES.keys()].filter(t => !PICKUP_MESSAGES.has(t) && !MANUAL_ONLY.has(t)),
        ).toEqual([]);
    });
});

describe.skipIf(WADS.length === 0)("DOOM-18: Freedoom's IWADs name nothing as Doom does", () => {
    describe.each(WADS)('%s', file => {
        const built = (() => {
            let out: { outputs: AssetOutput[]; notes: string[] } | undefined;
            return () => {
                if (out) return out;
                const extractor = doomAssetExtractor();
                const input = [inputFor(file)];
                const list = extractor.listAssets(input, 'files');
                /* the maps and Ref: the pictures and textures carry no words */
                const ids = list.assets
                    .map(a => a.id)
                    .filter(id => id !== 'icons' && !id.startsWith('atlas.'));
                out = {
                    outputs: ids.flatMap(id => extractor.buildAsset(id, input)),
                    notes: list.notes,
                };
                return out;
            };
        })();
        const locations = () =>
            built().outputs.flatMap(o => (o.kind === 'location' ? [o.location] : []));
        const pins = () =>
            locations().flatMap(l => (l.map?.layers ?? []).flatMap(layer => layer.landmarks));

        it(
            'names no Doom thing in any pin, guide row, Ref entry or note',
            () => {
                const texts = [
                    ...pins().flatMap(pinTexts),
                    ...locations().flatMap(l => (l.objectives ?? []).map(o => o.label)),
                    ...built().outputs.flatMap(o =>
                        o.kind === 'notes' ? wordsIn(JSON.parse(o.json)) : [],
                    ),
                    ...built().notes,
                ];
                expect(texts.length).toBeGreaterThan(100);
                expect([...new Set(texts.flatMap(doomNamesIn))]).toEqual([]);
            },
            BUILD_TIMEOUT_MS,
        );

        it(
            'names every item pin by a Freedoom name, and places secrets by them',
            () => {
                const items = pins().filter(p => ITEM_CATEGORIES.has(p.category ?? ''));
                expect(items.length).toBeGreaterThan(0);
                expect(items.filter(p => !FREEDOOM_NAMES.has(p.label)).map(p => p.label)).toEqual(
                    [],
                );
                /* a secret's note says where it is by a pin: some by an item's Freedoom name */
                const itemNames = new Set(items.map(p => p.label));
                const placedByItem = pins().filter(
                    p =>
                        p.category === 'secrets' &&
                        [...itemNames].some(n => p.context?.includes(`the ${n}`)),
                );
                expect(placedByItem.length).toBeGreaterThan(0);
            },
            BUILD_TIMEOUT_MS,
        );

        it("names each weapon as the IWAD's tags do", () => {
            const strings = dehackedStrings(file);
            for (const [id, tag] of Object.entries(WEAPON_TAGS)) {
                const theirs = strings.get(tag);
                expect(theirs, tag).toBeDefined();
                expect(
                    WEAPON_NAMES[id as keyof typeof WEAPON_TAGS].freedoom.toLowerCase(),
                    tag,
                ).toBe(theirs?.toLowerCase());
            }
        });

        it("names each pickup as the IWAD's pickup message does", () => {
            const strings = dehackedStrings(file);
            for (const [type, key] of PICKUP_MESSAGES) {
                const message = strings.get(key);
                expect(message, key).toBeDefined();
                expect(message?.toLowerCase(), key).toContain(
                    PICKUP_NAMES.get(type)?.freedoom.toLowerCase(),
                );
            }
        });

        it("draws the Inventory's Freedoom slots from the same names", () => {
            const labels = catalogue.items
                .filter(i => i.id.startsWith('freedoom_'))
                .map(i => i.label);
            expect(labels.length).toBeGreaterThan(0);
            expect(labels.filter(l => !FREEDOOM_NAMES.has(l))).toEqual([]);
        });
    });
});
