import { Bytes } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CHOCOLATE_DOOM_WASM32 as O, CHOCOLATE_DOOM_WASM32_BUILD } from './offsets-wasm32.js';
import { doomPlugin } from './source.js';

/* the item and demo flags these tests are about; the level guide's flags have decode.test.ts */
const itemAndDemoFlags = (flags: Record<string, boolean> | undefined) =>
    Object.fromEntries(
        Object.entries(flags ?? {}).filter(([k]) => k.startsWith('item_') || k === 'attract_demo'),
    );

/* A fake engine memory, laid out per offsets-wasm32.ts: one flat 32-bit address space. */
const PLAYERS = 0x200000;
const MOBJ = 0x210000;
const SECTORS = 0x220000;
const HEAD = 0x230000;
const IMP = 0x240000;
const STIM = 0x250000;
const INFO_IMP = 0x260000;
const INFO_STIM = 0x260100;
const MOBJ_FN = 7;

function fakeEngine() {
    const ram = Buffer.alloc(0x300000);
    const symbols = new Map<string, number>();
    let next = 0x100000;
    const global = (name: string, value: number) => {
        symbols.set(name, next);
        ram.writeInt32LE(value, next);
        next += 16;
    };
    const globals: Record<string, number> = {
        consoleplayer: 0,
        gamestate: 0,
        gameskill: 2,
        gameepisode: 1,
        gamemap: 1,
        leveltime: 700,
        totalkills: 29,
        totalitems: 49,
        totalsecret: 4,
        numsectors: 3,
        menuactive: 0,
        demoplayback: 0,
        gametic: 700,
        sectors: SECTORS,
    };
    for (const [k, v] of Object.entries(globals)) global(k, v);
    symbols.set('players', PLAYERS);
    /* where the engine's link map puts it: the 4 ints just before players[] */
    symbols.set('playeringame', PLAYERS - 16);
    ram.writeInt32LE(1, PLAYERS - 16);
    symbols.set('thinkercap', HEAD);
    /* a function's "address" is a table index, and the core says it as a symbol */
    symbols.set('P_MobjThinker', MOBJ_FN);

    ram.writeUInt32LE(MOBJ, PLAYERS + O.player.mo);
    ram.writeInt32LE(100, PLAYERS + O.player.armorpoints);
    ram.writeInt32LE(1, PLAYERS + O.player.cards + 2 * 4);
    ram.writeInt32LE(1, PLAYERS + O.player.weaponowned + 4);
    ram.writeInt32LE(1, PLAYERS + O.player.readyweapon);
    ram.writeInt32LE(50, PLAYERS + O.player.ammo);
    ram.writeInt32LE(5, PLAYERS + O.player.killcount);
    ram.writeInt32LE(2, PLAYERS + O.player.secretcount);
    ram.writeInt32LE(-64 * 65536, MOBJ + O.mobj.x);
    ram.writeInt32LE(128 * 65536, MOBJ + O.mobj.y);
    ram.writeUInt32LE(0x80000000, MOBJ + O.mobj.angle);
    ram.writeInt32LE(73, MOBJ + O.mobj.health);

    /* sector 1 is a secret not yet found, sector 2 a secret found (special cleared after) */
    ram.writeInt16LE(9, SECTORS + 1 * O.sector.sizeof + O.sector.special);

    ram.writeUInt32LE(IMP, HEAD + O.thinker.next);
    const mobj = (at: number, nextAt: number, info: number, flags: number) => {
        ram.writeUInt32LE(nextAt, at + O.thinker.next);
        ram.writeUInt32LE(MOBJ_FN, at + O.thinker.function);
        ram.writeUInt32LE(info, at + O.mobj.info);
        ram.writeInt32LE(flags, at + O.mobj.flags);
    };
    mobj(IMP, STIM, INFO_IMP, O.mf.countKill);
    ram.writeInt32LE(320 * 65536, IMP + O.mobj.x);
    ram.writeInt32LE(-128 * 65536, IMP + O.mobj.y);
    ram.writeInt32LE(45, IMP + O.mobj.health);
    mobj(STIM, HEAD, INFO_STIM, O.mf.special);
    ram.writeInt16LE(64, STIM + O.mobj.spawnpoint);
    ram.writeInt16LE(96, STIM + O.mobj.spawnpoint + 2);
    ram.writeInt16LE(2011, STIM + O.mobj.spawnpoint + 6);
    ram.writeInt32LE(3001, INFO_IMP);
    ram.writeInt32LE(60, INFO_IMP + O.mobjinfo.spawnhealth);
    ram.writeInt32LE(2011, INFO_STIM);

    const memory = (commandLine: readonly string[] = []): GameMemory => ({
        buildId: CHOCOLATE_DOOM_WASM32_BUILD,
        commandLine,
        moduleBase: 0n,
        refreshMappings: () => undefined,
        isValidRange: () => true,
        resolveSymbol: name => {
            const a = symbols.get(name);
            return a === undefined ? null : BigInt(a);
        },
        read: (address, length) => {
            const at = Number(address);
            return at + length > ram.length
                ? null
                : new Bytes(Uint8Array.from(ram.subarray(at, at + length)));
        },
    });
    return { ram, memory, symbols };
}

describe('Chocolate Doom (WebAssembly) source', () => {
    it('accepts the engine build the offsets were checked against, and no other here', () => {
        expect(doomPlugin.supportedBuildIds.has(CHOCOLATE_DOOM_WASM32_BUILD)).toBe(true);
    });

    /* DOOM-17: the dots go by the names of the IWAD on the engine's command line */
    it("names the monsters by Doom's names on id's IWAD, and Freedoom's on Freedoom's", () => {
        const labels = (iwad: string) =>
            doomPlugin
                .createSession(fakeEngine().memory(['-iwad', iwad]))
                ?.poll()
                ?.enemies?.map(e => e.label);
        expect(labels('doom.wad')).toEqual(['Imp']);
        expect(labels('freedoom1.wad')).toEqual(['Serpentipede']);
    });

    it('reads the player, the level, the monsters and the secrets from the 32-bit layout', () => {
        const { memory } = fakeEngine();
        const state = doomPlugin.createSession(memory(['-iwad', 'freedoom1.wad']))?.poll();
        expect(state).toMatchObject({
            phase: 'in_stage',
            locationId: 'freedoom1.e1m1',
            /* Freedoom's IWAD: its Bring On The Pain and its Handgun, under the ids the app names
             * so (DOOM-18) */
            difficulty: 'freedoom_hmp',
            position: { x: -64, y: 0, z: 128, headingDeg: 180 },
            variant: 'freedoom',
            equipped: 'freedoom_pistol',
            flagSets: { secrets: [0b000] },
        });
        expect(state?.counters).toMatchObject({
            health: 73,
            armor: 100,
            kills: 5,
            killsTotal: 29,
            itemsTotal: 49,
            secrets: 2,
            secretsTotal: 4,
            levelSeconds: 20,
        });
        expect(state?.enemies).toEqual([
            { id: 'mobj_240000', label: 'Serpentipede', x: 320, y: 0, z: -128, headingDeg: 0, health: { left: 45, full: 60 } },
        ]);
        expect(itemAndDemoFlags(state?.flags)).toEqual({
            item_64_96_2011: true,
            attract_demo: false,
        });
        /* DOOM-15: the level guide's flags come through from the game's memory too */
        expect(state?.flags).toHaveProperty('freedoom1.e1m1.key_done.red_keycard', true);
        expect(state?.flags).toHaveProperty('freedoom1.e1m1.key_done.blue_keycard', false);
    });

    /* DOOM-12: the demo page's engine plays its attract demos through this source */
    it("follows an attract demo's marine in its level, with the demo's own run", () => {
        const { ram, memory, symbols } = fakeEngine();
        ram.writeInt32LE(1, symbols.get('demoplayback') ?? -1);
        const state = doomPlugin.createSession(memory(['-iwad', 'freedoom1.wad']))?.poll();
        expect(state).toMatchObject({
            phase: 'title',
            locationId: 'freedoom1.e1m1',
            position: { x: -64, y: 0, z: 128, headingDeg: 180 },
            /* DOOM-12: the level's live monsters, read from the same thinkers as in play */
            enemies: [expect.objectContaining({ label: 'Serpentipede' })],
            flags: { attract_demo: true },
        });
        /* the demo's own run, shown as it plays (DOOM-12) */
        expect(state?.counters).toHaveProperty('health');
    });

    it("doesn't carry the items an attract demo saw into the player's game of the same map", () => {
        const { ram, memory, symbols } = fakeEngine();
        const demoplayback = symbols.get('demoplayback') ?? -1;
        ram.writeInt32LE(1, demoplayback);
        const session = doomPlugin.createSession(memory(['-iwad', 'freedoom1.wad']));
        /* the demo's poll records the Stimpack as seen: the leak under test */
        expect(itemAndDemoFlags(session?.poll()?.flags)).toEqual({
            item_64_96_2011: true,
            attract_demo: true,
        });
        /* the demo ends and the player starts the same map: the Stimpack is gone from the start */
        ram.writeInt32LE(0, demoplayback);
        ram.writeUInt32LE(HEAD, IMP + O.thinker.next);
        expect(itemAndDemoFlags(session?.poll()?.flags)).toEqual({ attract_demo: false });
    });

    /* DOOM-16: Freedoom's co-op reels play three marines (Freedoom 1's DEMO2 to DEMO4) */
    it("DOOM-16: shows a co-op reel's other marines as partners, following them", () => {
        const { ram, memory, symbols } = fakeEngine();
        ram.writeInt32LE(1, symbols.get('demoplayback') ?? -1);
        const marine = (slot: number, at: number, x: number) => {
            ram.writeInt32LE(1, PLAYERS - 16 + slot * 4);
            ram.writeUInt32LE(at, PLAYERS + slot * O.player.sizeof + O.player.mo);
            ram.writeInt32LE(x * 65536, at + O.mobj.x);
            ram.writeInt32LE(32 * 65536, at + O.mobj.y);
        };
        marine(1, MOBJ + 0x400, 100);
        marine(2, MOBJ + 0x800, 200);
        const session = doomPlugin.createSession(memory(['-iwad', 'freedoom1.wad']));
        const state = session?.poll();
        expect(state).toMatchObject({ phase: 'title', flags: { attract_demo: true } });
        expect(state?.partners).toEqual([
            {
                player: 2,
                locationId: 'freedoom1.e1m1',
                position: { x: 100, y: 0, z: 32, headingDeg: 0 },
            },
            {
                player: 3,
                locationId: 'freedoom1.e1m1',
                position: { x: 200, y: 0, z: 32, headingDeg: 0 },
            },
        ]);
        ram.writeInt32LE(164 * 65536, MOBJ + 0x400 + O.mobj.x);
        expect(session?.poll()?.partners?.[0]?.position?.x).toBe(164);
    });

    it('marks a secret found once the engine clears its special', () => {
        const { ram, memory } = fakeEngine();
        const session = doomPlugin.createSession(memory(['-iwad', 'freedoom1.wad']));
        expect(session?.poll()?.flagSets?.secrets).toEqual([0b000]);
        ram.writeInt16LE(0, SECTORS + 1 * O.sector.sizeof + O.sector.special);
        expect(session?.poll()?.flagSets?.secrets).toEqual([0b010]);
    });

    it('refuses to start when the core cannot say where a global lives, and drops a poll whose read fails', () => {
        const { memory } = fakeEngine();
        const m = memory();
        expect(doomPlugin.createSession({ ...m, resolveSymbol: () => null })).toBeNull();
        const failing = doomPlugin.createSession({ ...m, read: () => null });
        expect(failing?.poll()).toBeNull();
    });
});
