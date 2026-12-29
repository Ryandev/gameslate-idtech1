import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { declaresFile, takesAnyType } from '@gameslate/sdk';
import { DOOM_CAMPAIGNS } from '../src/campaigns.js';
import { MENU_ARCHIVE } from '../src/tools/menu-titles.js';
import assets from './assets.js';

/*
 * What the manifest must agree with that `validate` and `support` can't see. They check the rest:
 * the builds the code reads (both ways), and `icons` against the pictures a pack shows.
 */
/* the parts read here; the build parses the whole file with PluginManifestSchema */
const manifest = z
    .object({
        name: z.string(),
        version: z.string(),
        games: z.array(
            z.object({
                id: z.string(),
                builds: z.array(z.object({ id: z.string(), version: z.string().optional() })),
                inputs: z
                    .array(z.object({ files: z.array(z.string()).optional(), partial: z.boolean().optional() }))
                    .default([]),
            }),
        ),
    })
    .parse(JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8')));
const pkg = z
    .object({ version: z.string() })
    .parse(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')));

/* a word in capitals with no lower case ("N64", "PS1", "GC") is an abbreviation */
const ABBREVIATION = /^(?=.*[A-Z])[A-Z0-9]{2,}$/;

describe('plugin manifest', () => {
    /* `name` heads the plugin's card in Settings: what the player knows it as, the console in full
     * or the game or port, with no bracketed note and no bare abbreviation (the maintainer,
     * 2026-12-14: "N64 (emulator)" and "PlayStation (PS1)" sat beside "GameCube") */
    it('is named as the player knows it', () => {
        expect(manifest.name).not.toMatch(/[()[\]{}]/);
        expect(manifest.name.split(/\s+/).filter(w => ABBREVIATION.test(w))).toEqual([]);
    });

    /* the release checks the tag against both, but only once the tag is pushed */
    it('carries the package version', () => {
        expect(manifest.version).toBe(pkg.version);
    });

    /* the app offers Build only for a game with input folders: five gameslate-n64 games had
     * extractors and none, so players couldn't build their maps (2026-12-06) */
    it('gives every game the assets module builds an input to build from', () => {
        const without = [...assets.extractors.keys()].filter(
            id => (manifest.games.find(g => g.id === id)?.inputs.length ?? 0) === 0,
        );
        expect(without).toEqual([]);
    });

    /* the page's "Works with:" line, when it finds a dsda-doom that isn't one of these */
    it("DOOM-39: names the versions of dsda-doom's own downloads", () => {
        const labelled = manifest.games
            .flatMap(g => g.builds)
            .flatMap(b => (b.version === undefined ? [] : [[b.id, b.version]]));
        expect(labelled).toEqual([
            ['dcd412d2aaff34498f5af3070a5de2a5e0bea520', '0.30.1'],
            ['7cfc07a44f9ad7a4c9f31425e9877c716078e6a7', '0.30.2'],
        ]);
    });

    /* the core asks "Build maps from it?" about the folder a game runs from only for an input that
     * names its files (its GAMEDIR-06), and takes the first that does, so the player's own comes
     * before Steam's: it names one WAD per campaign the extractor finds in a folder, neither asking
     * for nothing nor leaving one out. `partial`, or a build there would drop Steam's maps */
    it("DOOM-40: offers a folder of the player's own for exactly the WADs a folder build reads", () => {
        const [own] = manifest.games.flatMap(g => g.inputs);
        expect([...(own?.files ?? [])].sort()).toEqual(
            [...new Set(DOOM_CAMPAIGNS.flatMap(c => c.wads))].sort(),
        );
        expect(own?.partial).toBe(true);
    });

    /* the question shows every input's files for the folder it found: "every file" would ask for
     * more than any build reads */
    it("DOOM-40: asks for WADs and the re-release's menu, never for every file", () => {
        const patterns = manifest.games.flatMap(g => g.inputs).flatMap(i => i.files ?? ['*']);
        expect(patterns.filter(p => takesAnyType(p))).toEqual([]);
        const steam = manifest.games.flatMap(g => g.inputs)[1]?.files ?? [];
        for (const name of [...DOOM_CAMPAIGNS.flatMap(c => c.wads), 'DOOM.WAD', MENU_ARCHIVE])
            expect(declaresFile(steam, '', name), name).toBe(true);
    });
});
