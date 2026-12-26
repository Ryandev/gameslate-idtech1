import fs from 'node:fs';
import {
    checkCatalogue,
    contrast,
    counterByRole,
    mixColours,
    parseSupportFile,
    type GameState,
} from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import pack from './pack.js';
import { PICKUP_CATEGORIES } from './tools/pins.js';
import { doomPlugin } from './source.js';

const state = (counters: Record<string, number>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'doom2_map01',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    counters,
});

describe('doom pack', () => {
    it('has a catalogue the core accepts', () => {
        expect(checkCatalogue(pack.catalogue)).toEqual([]);
    });

    /* the goal's line says which secret, describeSecret where, then how it opens: the card stops before that */
    it("DOOM-37: cuts a secret's card to where it is", () => {
        const secrets = pack.catalogue.pinCategories?.find(c => c.id === 'secrets');
        expect(secrets?.cardSentences).toBe(1);
    });

    it('DOOM-21: calls a found secret\'s pin "Found"', () => {
        const secrets = pack.catalogue.pinCategories?.find(c => c.id === 'secrets');
        expect(secrets?.doneWord).toBe('Found');
    });

    /* The core words a done pin "Opened" unless its category says otherwise: a pickup is collected. */
    it('DOOM-21: names every pickup category\'s done pins "Collected"', () => {
        const categories = pack.catalogue.pinCategories ?? [];
        expect(PICKUP_CATEGORIES.size).toBeGreaterThan(0);
        for (const id of PICKUP_CATEGORIES) {
            expect(categories.find(c => c.id === id)?.doneWord, id).toBe('Collected');
        }
    });

    /* The core finds health and armor by role (AI chips); Doom shows them as its HUD does. */
    it('declares health and armor by role, as HUD percents', () => {
        const s = state({ health: 150, armor: 50 });
        expect(counterByRole(pack.catalogue, s, 'health')).toMatchObject({
            text: '150%',
            fraction: 1.5,
        });
        expect(counterByRole(pack.catalogue, s, 'armor')?.text).toBe('50%');
    });

    it('DOOM-06: tells the AI the health alone when the armour was not read', () => {
        const facts = pack.describeState?.(state({ health: 100 })) ?? [];
        expect(facts).toContain('100% health');
        expect(facts.join(' ')).not.toMatch(/armor/);
        expect(pack.describeState?.(state({ health: 100, armor: 0 }))).toEqual([
            '100% health',
            '0% armor',
        ]);
    });

    it('DOOM-07: leaves an unread ratio out of the status strip, and spells the rest out', () => {
        const strip = pack.ui?.statusStrip?.(
            state({ kills: 3, killsTotal: 24, secrets: 1, secretsTotal: 2 }),
        );
        expect(strip).toEqual({
            label: 'DOOM2_MAP01',
            detail: 'Kills 3/24 · Secrets 1/2',
            detailShort: 'K 3/24 · S 1/2',
        });
    });

    it('ships a support record, a README of the usual parts and a top-level summary row', () => {
        const gameReadme = fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8');
        const repoReadme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
        const record = parseSupportFile(
            fs.readFileSync(new URL('./support.json', import.meta.url), 'utf8'),
        );
        expect(record.gameId).toBe(pack.id);
        const buildIds = record.builds.map(b => b.id);
        for (const buildId of doomPlugin.supportedBuildIds.keys()) {
            expect(buildIds).toContain(buildId);
        }
        /* YAML at the README's top as well would be a second record, free to disagree */
        expect(gameReadme).not.toMatch(/^---/);
        let lastPos = -1;
        for (const heading of [
            '## Builds & Asset Extraction',
            '## Map',
            '## Vitals, Inventory, Missions & Reference',
            '## Limitations',
            '## Verification',
        ]) {
            const idx = gameReadme.indexOf(heading);
            expect(idx, heading).toBeGreaterThan(lastPos);
            lastPos = idx;
        }
        expect(repoReadme).toMatch(
            /<!-- gameslate:support-table:start -->[\s\S]*\(src\/README\.md\)[\s\S]*<!-- gameslate:support-table:end -->/,
        );
    });
});

describe("doom's theme", () => {
    /* the core's SHELL-16 (its ui:demo failed 0.7.0 at 1.04:1): the current tab's plate, 13% of the
     * page's top over the base, stands 1.08-1.35:1 off the bar. The sdk's themeProblems checks this
     * from the release after 0.4.5 (tabPlateLift); drop this test once theme.test.ts runs on it */
    it("keeps the current tab's plate in sight on the bar", () => {
        const c = pack.theme?.colors ?? {};
        const plate = mixColours(c.appBg ?? '', c.pageTop ?? '', 0.13);
        const lift = contrast(plate, c.panelBg ?? '');
        expect(lift).toBeGreaterThanOrEqual(1.08);
        expect(lift).toBeLessThanOrEqual(1.35);
    });
});
