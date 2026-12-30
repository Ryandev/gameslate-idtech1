import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    packViewsFor,
    progressCountProblems,
    spoilerProblems,
    type AssetOutput,
    type GameState,
    type InputFile,
} from '@mabelguide/sdk';
import { buildPlugin } from '@mabelguide/sdk/build';
import {
    AssetSandbox,
    InputSet,
    inspectPlugin,
    loadQuickJs,
    readPluginManifest,
    type InspectedPlugin,
} from '@mabelguide/sdk/host';
import { beforeAll, describe, expect, it } from 'vitest';
import doomPack from '../src/pack.js';
import { doomPlugin } from '../src/source.js';
import { doomAssetExtractor } from '../src/tools/assets.js';
import { buildWad, spriteLumps, squareRoomLumps } from '../src/tools/synthetic-wad.js';
import { DOOM_ICON_SPRITES } from '../src/icons.js';
import { ICON_ASSET } from '../src/tools/icons.js';
import { DSDA_0_30_1 as O } from '../src/offsets.js';
import { HEAD, IMP, fakeDoom, setWads } from '../src/fake-dsda.js';

/*
 * A clock that never moves: this test isn't about the sandbox's time budgets, and on the real
 * clock a load or poll slow on a loaded machine was cut off as over its budget (2026-12-18).
 * The core holds each budget with its own test. The plugin's code here must end by itself.
 */
const stillClock = (): number => 0;

/*
 * The plugin as the core runs it: built with the sdk's builder, checked and loaded by the sdk's
 * host (the core's own sandbox), and compared with the same code run natively.
 */

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'idtech1-sandbox-'));
let plugin: InspectedPlugin;

beforeAll(async () => {
    await buildPlugin({
        srcDir: path.resolve(__dirname),
        outDir: out,
        testedWith: ['test'],
    });
    const read = readPluginManifest(out);
    if ('problem' in read) throw new Error(read.problem);
    const inspected = inspectPlugin(await loadQuickJs(), out, read.manifest, {
        coreVersion: 'test',
        log: () => {},
        now: stillClock,
    });
    if (typeof inspected === 'string') throw new Error(inspected);
    plugin = inspected;
}, 60_000);

const withoutClock = (s: GameState | null | undefined) =>
    s ? { ...s, provenance: { ...s.provenance, asOf: 0 } } : s;

/* an IWAD with every inventory sprite and one map, written to disk, and the core's asset sandbox
 * over it */
async function iwadSandbox() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idtech1-wad-'));
    const wadFile = path.join(dir, 'doom2.wad');
    const wad = buildWad(
        [
            { name: 'PLAYPAL', data: Buffer.alloc(768, 90) },
            /* the inventory's pictures, built in the sandbox too (DOOM-08) */
            ...spriteLumps(Object.values(DOOM_ICON_SPRITES)),
            ...squareRoomLumps([
                { x: 128, y: 128, type: 1 },
                { x: 64, y: 64, type: 2011 },
            ]),
        ],
        'IWAD',
    );
    fs.writeFileSync(wadFile, wad);
    const inputs = new InputSet([wadFile]);
    const boxed = new AssetSandbox(await loadQuickJs(), {
        name: 'idtech1',
        code: plugin.assets?.code ?? '',
        inputs,
        log: () => {},
        now: stillClock,
    });
    return { wad, inputs, boxed };
}

describe('in the sandbox', () => {
    it('is accepted by the core, with no warnings', () => {
        expect(plugin.live.sources.map(s => s.gameId)).toEqual(['doom']);
        expect(plugin.assets?.games).toEqual(['doom']);
        expect(plugin.warnings).toEqual([]);
        /* Doom's registry entry (plugin/registry) ships in the build */
        expect(plugin.registryGames).toEqual(['doom']);
    });

    it('names nothing it holds back in always-drawn text', () => {
        for (const pack of plugin.live.packs) expect(spoilerProblems(pack.catalogue)).toEqual([]);
    });

    /*
     * Design rule 12 (ITEMS-42): a count toward a whole opens the checklist of what's left. The
     * level's kills, items and secrets open none yet (README, Limitations): each is a list to
     * build from the level's THINGS and sectors. Only shrinks.
     */
    it('lists every count toward a whole that opens nothing', () => {
        const open = plugin.live.packs.flatMap(p => progressCountProblems(p.catalogue).map(m => /"([^"]+)"/.exec(m)?.[1]));
        expect(open).toEqual(['kills', 'items', 'secrets']);
    });

    it('decodes dsda-doom exactly as natively, poll after poll', () => {
        const a = fakeDoom();
        const b = fakeDoom();
        for (const mem of [a, b])
            setWads(mem, [
                ['/s/doom2.wad', O.wadSource.iwad],
                ['/s/nerve.wad', O.wadSource.pwad],
            ]);
        const boxed = plugin.live.sources[0]?.createSession(a.memory());
        const native = doomPlugin.createSession(b.memory());
        const first = boxed?.poll();
        expect(first?.locationId).toBe('nerve.map01');
        expect(withoutClock(first)).toEqual(withoutClock(native?.poll()));
        for (const mem of [a, b]) mem.at(IMP + BigInt(O.thinker.next), 8).writeBigUInt64LE(HEAD);
        const second = boxed?.poll();
        expect(withoutClock(second)).toEqual(withoutClock(native?.poll()));
        const pack = plugin.live.packs[0];
        expect(pack && second && packViewsFor(pack, second)).toEqual(
            second && packViewsFor(doomPack, second),
        );
    });

    /* DOOM-12: the core's sandbox passes an attract demo's map and marine through, and its views */
    it("follows an attract demo's marine in its map, with the demo's own run", () => {
        const mem = fakeDoom();
        mem.global('demoplayback', 1);
        const state = plugin.live.sources[0]?.createSession(mem.memory())?.poll();
        expect(state?.locationId).toBe('doom2.map01');
        expect(state?.position).toEqual({ x: -64, y: 0, z: 128, headingDeg: 180 });
        expect(state?.phase).toBe('title');
        expect(state?.flags).toMatchObject({ attract_demo: true });
        for (const field of ['difficulty', 'inventory', 'counters', 'flagSets']) {
            expect(state).toHaveProperty(field);
        }
        /* the level's live monsters are shown, as in play: level data, not progress (DOOM-12) */
        expect(state?.enemies?.map(e => e.label)).toEqual(['Imp']);
        const pack = plugin.live.packs[0];
        expect(pack && state && packViewsFor(pack, state).statusStrip).toEqual({
            label: 'MAP01',
            detail: "Watching the game's demo",
        });
    });

    it('extracts a map exactly as natively', async () => {
        const { wad, inputs, boxed } = await iwadSandbox();
        const native = doomAssetExtractor();
        const input: InputFile = { name: 'doom2.wad', size: wad.length, read: (o, l) => wad.subarray(o, o + l) };
        /* DOOM-28: a floorplan's heights cross as a reference too */
        const withHeights = <T extends { drawing: { heights?: { reach: number } | undefined } }>(o: T, bytes: Uint8Array | undefined) => {
            expect(bytes?.length).toBeGreaterThan(0);
            const heights = { data: [...(bytes ?? [])], reach: o.drawing.heights?.reach };
            return { ...o, drawing: { ...o.drawing, heights } };
        };
        const nativeList = native.listAssets([input], 'files');
        expect(boxed.list('doom', 'files')).toEqual(nativeList);
        expect(nativeList.assets.map(a => a.id)).toContain(ICON_ASSET);
        for (const { id } of nativeList.assets) {
            const fromBox = boxed.build('doom', id);
            const fromNative = native.buildAsset(id, [input]);
            const wire = fromNative.map((o: AssetOutput) =>
                o.kind === 'mesh'
                    ? { ...o, data: [...o.data] }
                    : o.kind === 'image'
                      ? { ...o, pixels: [...o.pixels] }
                      : o.kind === 'floorplan'
                        ? withHeights(o, o.drawing.heights?.data)
                        : o,
            );
            const boxedWire = fromBox.outputs.map(o =>
                o.kind === 'mesh'
                    ? { ...o, data: [...(fromBox.binaries[o.data] ?? [])] }
                    : o.kind === 'image'
                      ? { ...o, pixels: [...(fromBox.binaries[o.pixels] ?? [])] }
                      : o.kind === 'floorplan'
                        ? withHeights(o, fromBox.binaries[o.drawing.heights?.data ?? -1])
                        : o,
            );
            expect(boxedWire).toEqual(wire);
        }
        boxed.dispose();
        inputs.close();
    }, 60_000);

    /*
     * The core writes one image format per game (its writer refuses a second) and keeps it across
     * runs; an image naming none is PNG, and the player's earlier runs wrote the atlases as PNG,
     * so PNG it stays. Why: on 2026-12-18 the PC's build failed "chainsaw: a
     * webp image, but this game's images are png": the pictures were webp, the atlases png (#9).
     */
    it("DOOM-08: builds every inventory picture in the format of the game's other images", async () => {
        const { inputs, boxed } = await iwadSandbox();
        const formats = new Map<string, string>();
        const icons: string[] = [];
        for (const { id } of boxed.list('doom', 'files').assets) {
            for (const o of boxed.build('doom', id).outputs) {
                if (o.kind !== 'image') continue;
                formats.set(`${id}/${o.id}`, o.encoding?.format ?? 'png');
                if (id === ICON_ASSET) icons.push(o.id);
            }
        }
        boxed.dispose();
        inputs.close();
        expect(icons).toEqual(Object.keys(DOOM_ICON_SPRITES));
        expect(formats.size).toBeGreaterThan(icons.length);
        expect(new Set(formats.values())).toEqual(new Set(['png']));
        expect([...formats].filter(([, f]) => f !== 'png')).toEqual([]);
    }, 60_000);
});
