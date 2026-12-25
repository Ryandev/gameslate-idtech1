import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guardNotNull, type GameState, type InputFile, type MapLandmark } from '@gameslate/sdk';
import type { PluginSession } from '@gameslate/sdk/plugin';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startEngine, type Engine } from './engine.js';
import { levelRecordsView } from './records.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { doomPlugin } from './source.js';
import { doomAssetExtractor } from './tools/assets.js';
import { PLAYER_HEIGHT } from './tools/specials.js';

/*
 * The live source against the pinned dsda-doom itself, playing Freedoom 1's attract demos with no
 * input. Skipped unless DSDA_DOOM_DIR (the engine's folder) and GAMESLATE_FREEDOOM1_WAD are set.
 * The timeouts have room for a loaded machine; none is a budget.
 */
const DIR = process.env.DSDA_DOOM_DIR;
const WAD = process.env.GAMESLATE_FREEDOOM1_WAD;
const POLL_MS = 100;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe.skipIf(!DIR || !WAD)('the pinned dsda-doom, playing its own demos', () => {
    let home = '';
    let engine: Engine | undefined;

    beforeEach(() => {
        home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsda-home-'));
    });
    afterEach(() => {
        engine?.stop();
        fs.rmSync(home, { recursive: true, force: true });
    });

    /* 0 while a level loads and fades in: no switch is said to be used or not then (DOOM-25) */
    function levelHasBegun({ memory }: Engine): boolean {
        const clock = memory.resolveSymbol('leveltime');
        guardNotNull(clock, 'no leveltime');
        return (memory.read(clock, 4)?.readInt32LE(0) ?? 0) > 0;
    }

    /** Starts the engine and polls until a demo plays a level that has begun. */
    async function inADemo(demo?: string): Promise<{ session: PluginSession; first: GameState }> {
        engine = await startEngine({ dir: DIR ?? '', wad: WAD ?? '', home }, demo);
        return demoOf(engine);
    }

    async function demoOf(engine: Engine): Promise<{ session: PluginSession; first: GameState }> {
        expect([...doomPlugin.supportedBuildIds.keys()]).toContain(engine.memory.buildId);
        const session = doomPlugin.createSession(engine.memory);
        guardNotNull(session, 'no session on the pinned build');
        for (;;) {
            await sleep(POLL_MS);
            expect(engine.child.exitCode, 'dsda-doom stopped').toBeNull();
            if (!levelHasBegun(engine)) continue;
            const state = session.poll();
            if (state?.flags.attract_demo) return { session, first: state };
        }
    }

    it("DOOM-33: reads a hurt monster's health, and no more than it began with, as a demo is played", async () => {
        const { session, first } = await inADemo('DEMO1');
        expect(first.enemies?.length).toBeGreaterThan(0);
        for (;;) {
            const enemies = session.poll()?.enemies ?? [];
            const healths = enemies.map(e => e.health);
            for (const h of healths) {
                guardNotNull(h?.full, 'a monster with no full amount');
                expect(h.left).toBeLessThanOrEqual(h.full);
            }
            /* the demo's marine shoots his first within seconds */
            if (healths.some(h => h?.full !== undefined && h.left < h.full)) return;
            expect(engine?.child.exitCode, 'the demo ended with none hurt').toBeNull();
            await sleep(POLL_MS);
        }
    }, 120_000);

    it('DOOM-27: knows the campaign of an IWAD the engine found by itself', async () => {
        /* the one WAD in the folder it's told of; one of id's in a folder it looks in first (its own,
         * the system's) would be found instead, and fail this */
        const wads = path.join(home, 'wads');
        fs.mkdirSync(wads);
        const wad = path.join(wads, 'freedoom1.wad');
        fs.symlinkSync(path.resolve(WAD ?? ''), wad);
        engine = await startEngine({ dir: DIR ?? '', wad, home, found: true });
        expect(engine.memory.commandLine).not.toContain('-iwad');
        const { first } = await demoOf(engine);
        expect(first.locationId).toMatch(/^freedoom1\.e\dm\d$/);
    }, 120_000);

    it("DOOM-24: reads each level's best from the stats file the engine loaded, and a demo adds none", async () => {
        const dataDir = path.join(home, '.local/share/dsda-doom/dsda_doom_data/freedoom1');
        fs.mkdirSync(dataDir, { recursive: true });
        /* version, total kills, then a level a line: lump, episode, map, best skill, three times,
         * exits, kills ever, bests, totals (made-up numbers, no two alike in a line) */
        fs.writeFileSync(
            path.join(dataDir, 'stats.txt'),
            [
                '1',
                '999',
                'E1M1 1 1 4 1001 1002 1003 11 1004 21 22 3 31 22 3',
                'E1M2 1 2 3 2001 2002 2003 12 2004 41 42 7 41 42 7',
                'E1M6 1 6 0 -1 -1 -1 0 5 0 0 0 -1 -1 -1',
                '',
            ].join('\n'),
        );
        const { session, first } = await inADemo();
        const expected = [
            { id: 'e1m1', when: 'Kills 21/31 · Items 22/22 · Secrets 3/3', status: 'missed' },
            { id: 'e1m2', when: 'Kills 41/41 · Items 42/42 · Secrets 7/7', status: 'done' },
            { id: 'e1m6', when: 'Not finished yet', status: 'later' },
        ];
        expect(levelRecordsView(first)[0]?.entries).toMatchObject(expected);
        /* the demo's marine kills on; the player's best stays */
        const killsAtFirst = first.counters?.kills ?? 0;
        for (;;) {
            await sleep(POLL_MS);
            const state = session.poll();
            if (!state || (state.counters?.kills ?? 0) <= killsAtFirst) continue;
            expect(levelRecordsView(state)[0]?.entries).toMatchObject(expected);
            return;
        }
    }, 120_000);

    it('DOOM-24: lists every level of the IWAD, unfinished, for a player with no stats yet', async () => {
        const { first } = await inADemo();
        const entries = levelRecordsView(first)[0]?.entries ?? [];
        expect(entries.map(e => e.title)).toEqual(
            [1, 2, 3, 4].flatMap(e => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(m => `E${e}M${m}`)),
        );
        expect(new Set(entries.map(e => e.status))).toEqual(new Set(['later']));
    }, 120_000);

    /** The pins of this category the player's own WAD gives this level, by the flag each ticks on. */
    function pinsByFlag(locationId: string, category: string): Map<string, MapLandmark> {
        const bytes = fs.readFileSync(WAD ?? '');
        const file: InputFile = {
            name: path.basename(WAD ?? ''),
            size: bytes.length,
            read: (o, l) => bytes.subarray(o, o + l),
        };
        const pins = doomAssetExtractor()
            .buildAsset(locationId, [file])
            .flatMap(o => (o.kind === 'location' ? (o.location.map?.layers ?? []) : []))
            .flatMap(l => l.landmarks)
            .filter(p => p.category === category);
        return new Map(
            pins.flatMap(p =>
                p.collectedBy && 'flag' in p.collectedBy ? [[p.collectedBy.flag, p]] : [],
            ),
        );
    }

    it('DOOM-25: follows exactly the one-time switches the Map pins, unused as a demo starts and ticked as its marine uses one', async () => {
        /* the second demo's marine uses a switch within its first half minute */
        const { session, first } = await inADemo('demo2');
        const pins = pinsByFlag(first.locationId, 'switches');
        expect(pins.size).toBeGreaterThan(1);
        const followed = Object.keys(first.flags).filter(f => f.includes('.switch_used.'));
        /* the WAD's lines and the engine's are the same ones, by index */
        expect(followed.sort()).toEqual([...pins.keys()].sort());
        for (const [flag, pin] of pins) expect(first.flags[flag], pin.id).toBe(false);
        for (;;) {
            await sleep(POLL_MS);
            expect(engine?.child.exitCode, 'the demo ended with no switch used').toBeNull();
            const state = session.poll();
            if (!state) continue;
            expect(state.locationId).toBe(first.locationId);
            const used = [...pins.keys()].filter(flag => state.flags[flag]);
            if (used.length === 0) continue;
            expect(used).toHaveLength(1);
            /* one that attaches only now, the switch already used, says so too */
            guardNotNull(engine, 'no engine');
            const late = doomPlugin.createSession(engine.memory);
            guardNotNull(late, 'no second session');
            let lateState = late.poll();
            while (!lateState) {
                await sleep(POLL_MS);
                lateState = late.poll();
            }
            for (const flag of used) expect(lateState.flags[flag], flag).toBe(true);
            const lateFlags = Object.keys(lateState.flags).filter(f => pins.has(f));
            expect(lateFlags).toHaveLength(pins.size);
            break;
        }
    }, 300_000);

    /** How high a sector is open now, in map units, read apart from the plugin's own reader. */
    function openingOf({ memory }: Engine, sector: number): number {
        const at = memory.resolveSymbol('sectors');
        guardNotNull(at, 'no sectors');
        const base = memory.read(at, 8)?.readBigUInt64LE(0) ?? 0n;
        const row = memory.read(base + BigInt(sector * O.sector.sizeof), O.sector.sizeof);
        guardNotNull(row, `no sector ${sector}`);
        const units = (offset: number) => row.readInt32LE(offset) / 65536;
        return units(O.sector.ceilingheight) - units(O.sector.floorheight);
    }

    /** How far from the pin the nearest marine of the demo stands. */
    function nearest(state: GameState, pin: MapLandmark): number {
        const marines = [state, ...(state.partners ?? [])].flatMap(m => m.position ?? []);
        return Math.min(...marines.map(m => Math.hypot(m.x - pin.world[0], m.z - pin.world[2])));
    }

    it('DOOM-32: follows exactly the doors the Map pins, and ticks one its marine opens by hand for good, though it shuts', async () => {
        /* about 40 s into the second demo a marine opens a door that shuts again */
        const { session, first } = await inADemo('demo2');
        guardNotNull(engine, 'no engine');
        const pins = pinsByFlag(first.locationId, 'doors');
        expect(pins.size).toBeGreaterThan(1);
        const followed = Object.keys(first.flags).filter(f => f.includes('.door_opened.'));
        expect(followed.sort()).toEqual([...pins.keys()].sort());
        for (const [flag, pin] of pins) expect(first.flags[flag], pin.id).toBe(false);
        /* where the nearest marine stood as each door was ticked */
        const from = new Map<string, number>();
        const seenOpen = new Set<string>();
        for (;;) {
            await sleep(POLL_MS);
            expect(engine.child.exitCode, 'the demo ended with no door shut again').toBeNull();
            const state = session.poll();
            if (!state) continue;
            expect(state.locationId).toBe(first.locationId);
            for (const [flag, pin] of pins)
                if (state.flags[flag] && !from.has(flag)) from.set(flag, nearest(state, pin));
            for (const flag of from.keys()) expect(state.flags[flag], flag).toBe(true);
            /* by hand: not worked from elsewhere, and the marine in front (the game's reach is 64) */
            const shutAgain = [...from].filter(([flag, away]) => {
                const pin = pins.get(flag);
                if (!engine || !pin || pin.context || away >= 128) return false;
                const opening = openingOf(engine, Number(pin.id.replace('door_', '')));
                if (opening >= PLAYER_HEIGHT) seenOpen.add(flag);
                return opening === 0 && seenOpen.has(flag);
            });
            if (shutAgain.length === 0) continue;
            /* one that attaches only now, the door shut again, says the same of every door */
            const late = doomPlugin.createSession(engine.memory);
            guardNotNull(late, 'no second session');
            let lateState = late.poll();
            while (!lateState) {
                await sleep(POLL_MS);
                lateState = late.poll();
            }
            for (const flag of pins.keys())
                expect(lateState.flags[flag], flag).toBe(state.flags[flag]);
            break;
        }
    }, 300_000);
});
