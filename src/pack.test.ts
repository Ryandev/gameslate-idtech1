import fs from 'node:fs';
import { checkCatalogue, contrast, counterByRole, mixColours, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import pack from './pack.js';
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

    /* describeSecret says which secret and where, then how it opens: the card stops before that. */
    it("cuts a secret's card to which secret and where", () => {
        const secrets = pack.catalogue.pinCategories?.find(c => c.id === 'secrets');
        expect(secrets?.cardSentences).toBe(2);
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

    it('ships a schema-aligned support README and top-level summary row', () => {
        const gameReadme = fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8');
        const repoReadme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
        const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(gameReadme);
        expect(fmMatch).not.toBeNull();
        const [, fm = '', body = ''] = fmMatch ?? [];
        expect(fm).toContain(`gameId: ${pack.id}`);
        for (const buildId of doomPlugin.supportedBuildIds.keys()) {
            expect(fm).toContain(`- id: ${buildId}`);
        }
        let lastPos = -1;
        for (const heading of [
            '## Builds & Asset Extraction',
            '## Map',
            '## Vitals, Inventory, Missions & Reference',
            '## Limitations',
            '## Verification',
        ]) {
            const idx = body.indexOf(heading);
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
