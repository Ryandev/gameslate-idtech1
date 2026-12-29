import { describe, expect, it } from 'vitest';
import { DSDA_0_30_1 as O } from './offsets.js';
import { doomPlugin } from './source.js';
import {
    HEAD,
    IMP,
    INFO_IMP,
    PARTNER_MOBJ,
    STATES,
    addMarine,
    fakeDoom,
    setGlobal,
    setMonster,
    setMonsterShare,
    setMonsterState,
    setWads,
} from './fake-dsda.js';

/* the item and demo flags these tests are about; the level guide's flags have decode.test.ts */
const itemAndDemoFlags = (flags: Record<string, boolean> | undefined) =>
    Object.fromEntries(
        Object.entries(flags ?? {}).filter(([k]) => k.startsWith('item_') || k === 'attract_demo'),
    );


describe('dsda-doom source', () => {
    it('reads the player, level stats and found secrets', () => {
        const session = doomPlugin.createSession(fakeDoom().memory());
        const state = session?.poll();
        expect(state).toMatchObject({
            phase: 'in_stage',
            locationId: 'doom2.map01',
            difficulty: 'hmp',
            position: { x: -64, y: 0, z: 128, headingDeg: 180 },
            equipped: 'super_shotgun',
            inventory: ['red_keycard', 'super_shotgun'],
            flagSets: { secrets: [0b010] },
        });
        expect(state?.counters).toMatchObject({
            health: 73,
            armor: 100,
            kills: 5,
            killsTotal: 19,
            secrets: 2,
            secretsTotal: 5,
            levelSeconds: 20,
        });
    });

    /* wad_source_t (w_wad.h): what each loaded file is */
    const [IWAD, PORT, AUTOLOAD, PWAD, DEH] = [0, 1, 2, 4, 7];
    const stateWith = (wads: Parameters<typeof setWads>[1]) => {
        const mem = fakeDoom();
        setWads(mem, wads);
        return doomPlugin.createSession(mem.memory())?.poll();
    };

    it('DOOM-27: scopes the map id by the campaign of the WADs the game has loaded', () => {
        const long = `/home/user/${'a folder/'.repeat(20)}`;
        expect(
            stateWith([
                ['/usr/share/dsda-doom.wad', PORT],
                [`${long}doom2.wad`, IWAD],
                [`${long}extra-music.wad`, AUTOLOAD],
                [`${long}fixes.deh`, DEH],
                /* a demo, which the game lists as a PWAD */
                [`${long}run.lmp`, PWAD],
                [`${long}nerve.wad`, PWAD],
                [`${long}another.wad`, PWAD],
            ])?.locationId,
        ).toBe('nerve.map01');
        expect(stateWith([['/spiele/Übel.wad', IWAD]])?.locationId).toBe('übel.map01');
        /* an IWAD the game found by itself, with no -iwad on its command line */
        expect(stateWith([['/games/plutonia.wad', IWAD]])?.locationId).toBe('plutonia.map01');
    });

    it('DOOM-27: says nothing until the game has found its IWAD', () => {
        expect(stateWith([])).toBeNull();
        expect(stateWith([['/usr/share/dsda-doom.wad', PORT]])).toBeNull();
        const mem = fakeDoom();
        setWads(mem, [['doom2.wad', IWAD]]);
        const session = doomPlugin.createSession(mem.memory());
        expect(session?.poll()?.locationId).toBe('doom2.map01');
        /* its PWADs join the list later, before it has a map */
        setGlobal(mem, 'gamemap', 0);
        expect(session?.poll()).toBeNull();
        setGlobal(mem, 'gamemap', 1);
        setWads(mem, [
            /* an IWAD another took the place of (source_skip) */
            ['doom.wad', -1],
            ['doom2.wad', IWAD],
            ['nerve.wad', PWAD],
        ]);
        expect(session?.poll()?.locationId).toBe('nerve.map01');
    });

    it('DOOM-27: drops the poll on a name with no end or that can’t be read', () => {
        expect(stateWith([['x'.repeat(5000), IWAD]])).toBeNull();
        const mem = fakeDoom();
        const memory = mem.memory();
        const list = mem.symbols.get('wadfiles');
        /* the list's own pointer, then its table, one at a time */
        for (const at of [list, 0xf00000n]) {
            const session = doomPlugin.createSession({
                ...memory,
                read: (address, length) => (address === at ? null : memory.read(address, length)),
            });
            expect(session?.poll()).toBeNull();
        }
    });

    /* DOOM-17: Freedoom's monsters go by Freedoom's names, a PWAD over it included */
    it("names the monsters by the IWAD loaded, not by the campaign's PWAD", () => {
        const labels = (iwad: string, pwad: string) =>
            stateWith([
                [iwad, IWAD],
                [pwad, PWAD],
            ])?.enemies?.map(e => e.label);
        expect(labels('freedoom2.wad', 'mod.wad')).toEqual(['Serpentipede']);
        expect(labels('doom2.wad', 'freedoom2.wad')).toEqual(['Imp']);
    });

    it('streams live monsters, and marks a placed item collected once it leaves the level', () => {
        const mem = fakeDoom();
        const session = doomPlugin.createSession(mem.memory());
        const first = session?.poll();
        expect(first?.enemies).toEqual([
            { id: 'mobj_a00000', label: 'Imp', x: 320, y: 0, z: -128, headingDeg: 0, health: { left: 60, full: 60 } },
        ]);
        expect(itemAndDemoFlags(first?.flags)).toEqual({ item_64_96_2011: true, attract_demo: false });
        /* DOOM-15: the level guide's flags come through from the game's memory too */
        expect(first?.flags).toHaveProperty('doom2.map01.key_done.red_keycard', true);
        expect(first?.flags).toHaveProperty('doom2.map01.key_done.blue_keycard', false);
        /* the player picks it up: the engine unlinks the Stimpack */
        mem.at(IMP + BigInt(O.thinker.next), 8).writeBigUInt64LE(HEAD);
        expect(itemAndDemoFlags(session?.poll()?.flags)).toEqual({ item_64_96_2011: false, attract_demo: false });
    });

    describe("DOOM-33: a monster's health and a boss's fight, from the game's memory", () => {
        const CYBERDEMON = 16;
        const pollOf = (mem: ReturnType<typeof fakeDoom>) =>
            doomPlugin.createSession(mem.memory())?.poll();

        it('gives a hurt boss its bar once it wakes, and takes it away when it goes back to waiting', () => {
            const mem = fakeDoom();
            setMonster(mem, CYBERDEMON, 2500, 4000);
            const session = doomPlugin.createSession(mem.memory());
            const boss = () => session?.poll()?.enemies?.[0];
            const health = { left: 2500, full: 4000 };
            for (const [state, awake] of [
                [0, false],
                [1, false],
                [2, true],
                [3, true],
                [1, false],
            ] as const) {
                setMonsterState(mem, state);
                expect(boss(), `state ${state}`).toMatchObject({ label: 'Cyberdemon', health });
                expect(boss()?.boss, `state ${state}`).toBe(awake ? true : undefined);
            }
        });

        it('sends no full amount where the map changes it', () => {
            const mem = fakeDoom();
            setMonster(mem, 3001, 30, 60);
            const health = () => pollOf(mem)?.enemies?.[0]?.health;
            setMonsterShare(mem, 2 * 65536);
            expect(health()).toEqual({ left: 30 });
            /* spawned in play, it has no share of its own */
            setMonsterShare(mem, 0);
            expect(health()).toEqual({ left: 30, full: 60 });
        });

        it('drops the poll when any of what it reads fails', () => {
            const mem = fakeDoom();
            setMonster(mem, CYBERDEMON, 2500, 4000);
            setMonsterState(mem, 2);
            const memory = mem.memory();
            const action = BigInt(O.state.action);
            const reads = {
                'the monster': IMP,
                'its kind': INFO_IMP,
                "the engine's states": mem.symbols.get('states'),
                'its state': STATES + BigInt(2 * O.state.sizeof) + action,
                'the state it waits in': STATES + action,
            };
            for (const [what, at] of Object.entries(reads)) {
                let blocked = 0;
                const session = doomPlugin.createSession({
                    ...memory,
                    read: (address, length) => {
                        if (address !== at) return memory.read(address, length);
                        blocked++;
                        return null;
                    },
                });
                expect(session?.poll(), what).toBeNull();
                expect(blocked, what).toBeGreaterThan(0);
            }
        });
    });

    /* DOOM-12: what a demo's marine saw in a level is not what the player saw there */
    it("doesn't carry the items an attract demo saw into the player's game of the same map", () => {
        const mem = fakeDoom();
        const demoplayback = mem.symbols.get('demoplayback');
        if (demoplayback === undefined) throw new Error('the fake has demoplayback');
        mem.at(demoplayback, 4).writeInt32LE(1);
        const session = doomPlugin.createSession(mem.memory());
        /* the demo's poll records the Stimpack as seen: the leak under test */
        const demo = session?.poll();
        expect(itemAndDemoFlags(demo?.flags)).toEqual({ item_64_96_2011: true, attract_demo: true });
        /* DOOM-12: the level's live monsters, read from the same thinkers as in play */
        expect(demo?.enemies).toEqual([expect.objectContaining({ label: 'Imp' })]);
        /* the demo's own run, shown as it plays (DOOM-12) */
        expect(demo?.counters).toHaveProperty('health');
        /* the demo ends and the player starts the same map: the Stimpack is gone from the start */
        mem.at(demoplayback, 4).writeInt32LE(0);
        mem.at(IMP + BigInt(O.thinker.next), 8).writeBigUInt64LE(HEAD);
        expect(itemAndDemoFlags(session?.poll()?.flags)).toEqual({ attract_demo: false });
    });

    it('DOOM-16: reads the other marines of a co-op game as partners, and follows them', () => {
        const mem = fakeDoom();
        addMarine(mem, 1, 100, 200);
        addMarine(mem, 3, -50, 10);
        const session = doomPlugin.createSession(mem.memory());
        expect(session?.poll()?.partners).toEqual([
            { player: 2, locationId: 'doom2.map01', position: { x: 100, y: 0, z: 200, headingDeg: 90 } },
            { player: 4, locationId: 'doom2.map01', position: { x: -50, y: 0, z: 10, headingDeg: 90 } },
        ]);
        mem.at(PARTNER_MOBJ + 0x100n + BigInt(O.mobj.x), 4).writeInt32LE(164 * 65536, 0);
        expect(session?.poll()?.partners?.[0]?.position?.x).toBe(164);
    });

    it('DOOM-16: alone in the game, sends no partners', () => {
        const state = doomPlugin.createSession(fakeDoom().memory())?.poll();
        expect(state).not.toBeNull();
        expect(state).not.toHaveProperty('partners');
    });

    it('DOOM-16: a failed read of who is in the game, or of a partner, drops the poll', () => {
        const mem = fakeDoom();
        addMarine(mem, 1, 100, 200);
        const reader = mem.memory();
        const blocked = (from: bigint, to: bigint) =>
            doomPlugin
                .createSession({
                    ...reader,
                    read: (a, n) => (a >= from && a < to ? null : reader.read(a, n)),
                })
                ?.poll();
        const ingame = mem.symbols.get('playeringame') ?? -1n;
        expect(blocked(ingame, ingame + 1n)).toBeNull();
        const players = mem.symbols.get('players') ?? -1n;
        const slot1 = players + BigInt(O.player.sizeof);
        expect(blocked(slot1, slot1 + 1n)).toBeNull();
        expect(blocked(PARTNER_MOBJ + 0x100n, PARTNER_MOBJ + 0x101n)).toBeNull();
        expect(blocked(0n, 1n)?.partners).toHaveLength(1);
    });

    it('refuses to start without the symbol table', () => {
        const mem = fakeDoom();
        mem.symbols.delete('players');
        expect(doomPlugin.createSession(mem.memory())).toBeNull();
    });

    it('drops a poll whose memory read fails instead of inventing state', () => {
        const mem = fakeDoom();
        const reader = mem.memory();
        const session = doomPlugin.createSession({ ...reader, read: () => null });
        expect(session?.poll()).toBeNull();
    });

    it("DOOM-39: attaches to dsda-doom's own Linux downloads, our build of it and the demo engine's, and no other", () => {
        expect([...doomPlugin.supportedBuildIds.keys()]).toEqual([
            'dcd412d2aaff34498f5af3070a5de2a5e0bea520',
            '7cfc07a44f9ad7a4c9f31425e9877c716078e6a7',
            '4c82b6ce72a4173179c49c6b13538376fe92e3e4',
            'd7571049a9455d37f275caf452832f9fee9fc7d7802128c2beffe7d9011eb2ce',
        ]);
    });
});

describe("Steam's DOOM + DOOM II", () => {
    it('names the KEX re-release as unreadable, with what to do instead', () => {
        const kex = doomPlugin.unsupportedExecutables?.find(u => u.executable === 'doom.exe');
        expect(kex?.reason).toMatch(/dsda-doom/);
    });
});
