import { createEvaluationContext, evaluate, getActiveChips, readCounter } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import type { DoomRawSnapshot } from './decode.js';
import type { RawThing } from './things.js';
import { decodeDoomSnapshot, foundSecretsBitset, mapIdFor } from './decode.js';
import { rawSnapshot } from './decode-fixture.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import pack from './pack.js';

const FIXED = 65536;

const raw = rawSnapshot;

describe('mapIdFor', () => {
    it.each([
        [{ campaign: 'doom', gamemode: O.gamemode.retail, episode: 1, map: 3 }, 'doom.e1m3'],
        [{ campaign: 'doom', gamemode: O.gamemode.shareware, episode: 1, map: 9 }, 'doom.e1m9'],
        [
            { campaign: 'plutonia', gamemode: O.gamemode.commercial, episode: 1, map: 7 },
            'plutonia.map07',
        ],
        [{ campaign: 'nerve', gamemode: O.gamemode.commercial, episode: 1, map: 9 }, 'nerve.map09'],
    ])('%o → %s', (over, id) => expect(mapIdFor(raw(over))).toBe(id));

    it("falls back to the game mode's stock campaign when the campaign isn't known", () => {
        expect(mapIdFor(raw({ campaign: null, gamemode: O.gamemode.commercial, map: 1 }))).toBe(
            'doom2.map01',
        );
        expect(mapIdFor(raw({ campaign: null, gamemode: O.gamemode.retail }))).toBe('doom.e1m3');
    });
});

/* the title between the demos' reels: its pictures, and a demo's tally screen */
const TITLE_ROWS = [
    { gamestate: O.gamestate.demoscreen },
    { demoPlayback: 1, gamestate: O.gamestate.demoscreen },
    { demoPlayback: 1, gamestate: O.gamestate.intermission },
    { demoPlayback: 1, gamestate: O.gamestate.finale },
];
/* an attract demo playing a level, seeded apart from the player's run in every field */
/* made-up values, on no game's record of its demos */
const DEMO = { demoPlayback: 1, episode: 2, map: 3, skill: 2 };

describe('the title screen', () => {
    it('reads as the title screen, not a level', () => {
        for (const over of [...TITLE_ROWS, DEMO]) {
            expect(decodeDoomSnapshot(raw(over)).phase).toBe('title');
        }
        expect(decodeDoomSnapshot(raw()).phase).toBe('in_stage');
    });

    /* The player struct and the level there are the demo's, not the player's: unread, not empty */
    it.each(TITLE_ROWS)('DOOM-02: %o leaves out what the demo marine and its level read', over => {
        /* a live monster in memory, so leaving the monsters out is the decoder's doing */
        const imp = { ...placed(3001), flags: O.mf.countKill, health: 60 };
        const s = decodeDoomSnapshot(raw({ ...over, things: [imp] }));
        for (const field of ['inventory', 'equipped', 'counters', 'flagSets', 'enemies']) {
            expect(s).not.toHaveProperty(field);
        }
        expect(s.flags).toEqual({});
        expect(s.position).toBeNull();
        expect(readCounter(s, 'health')).toBeUndefined();
    });

    /* Regression: the title's locationId and difficulty were the attract demo's map and skill */
    it.each(TITLE_ROWS)('DOOM-01: %o is at the title, with no difficulty, not a map', over => {
        const s = decodeDoomSnapshot(raw({ ...over, episode: 1, map: 5, skill: 2 }));
        expect(s.locationId).toBe('title');
        expect(s).not.toHaveProperty('difficulty');
    });

    /* The strip needs the kill counters, which the title leaves out: no "TITLE" with ratios */
    it.each(TITLE_ROWS)('%o shows no status strip', over =>
        expect(pack.ui?.statusStrip?.(decodeDoomSnapshot(raw(over)))).toBeNull(),
    );

    it.each([...TITLE_ROWS, DEMO])(
        'DOOM-03: offers no "How do I reach the exit?" chip in %o',
        over => {
            const chipIds = (r: DoomRawSnapshot) => {
                const state = decodeDoomSnapshot(r);
                const ctx = createEvaluationContext(pack.catalogue, state);
                return getActiveChips(pack.catalogue, state, { location: 'E1M5' }, ctx).map(
                    c => c.id,
                );
            };
            expect(chipIds(raw(over))).toEqual([]);
            expect(chipIds(raw())).toContain('find_exit');
        },
    );

    it('reads the same snapshot as the player when no demo plays', () => {
        const s = decodeDoomSnapshot(raw());
        expect(s.counters).toMatchObject({ health: 87, armor: 50, shells: 12, kills: 10 });
        expect(s.flagSets).toHaveProperty('secrets');
        expect(s).toHaveProperty('enemies');
        expect(s.position).not.toBeNull();
        expect(s.flags).toMatchObject({ attract_demo: false });
    });

    it.each(TITLE_ROWS)('reads a held key as unknown in %o, not as missing', over => {
        const s = decodeDoomSnapshot(raw(over));
        const ctx = createEvaluationContext(pack.catalogue, s);
        expect(evaluate({ has: 'blue_keycard' }, s, ctx)).toBe('unknown');
    });

    it.each([
        { gamestate: O.gamestate.intermission },
        { gamestate: O.gamestate.level, menuActive: 1 },
        DEMO,
    ])('%o still reads what the player holds', over =>
        expect(decodeDoomSnapshot(raw(over)).inventory).toContain('blue_keycard'),
    );
});

describe('an attract demo playing a level (DOOM-12)', () => {
    const { secret, wasSecret } = O.secf;
    /* everything the player's run reads is set, so a field the demo leaks shows up */
    const demo = () =>
        decodeDoomSnapshot(
            raw({
                ...DEMO,
                backpack: 1,
                sectorFlags: [wasSecret, secret | wasSecret],
                itemsSeen: ['item_64_96_2011'],
                mobj: { x: 640 * FIXED, y: -1280 * FIXED, z: 16 * FIXED, angle: 0x80000000 },
            }),
        );

    it("is in the demo's map, following its marine", () => {
        const s = demo();
        expect(s.locationId).toBe('doom.e2m3');
        expect(s.position).toEqual({ x: 640, y: 16, z: -1280, headingDeg: 180 });
        expect(s.flags).toMatchObject({ attract_demo: true });
    });

    it('follows the marine as the demo moves it', () => {
        const at = (x: number) =>
            decodeDoomSnapshot(raw({ ...DEMO, mobj: { x: x * FIXED, y: 0, z: 0, angle: 0 } }))
                .position?.x;
        expect([at(100), at(164)]).toEqual([100, 164]);
    });

    /* SHELL-28 keeps nothing from the title phase, so the demo's run is shown live, as it plays */
    it("DOOM-12: carries the demo's own run, as it plays: skill, numbers, keys, items, secrets", () => {
        const s = demo();
        expect(s.phase).toBe('title');
        expect(s.difficulty).toBeDefined();
        expect(s.difficulty).toBe(decodeDoomSnapshot(raw({ skill: DEMO.skill })).difficulty);
        expect(s.counters).toMatchObject({ health: 87, armor: 50, shells: 12, kills: 10 });
        expect(s.inventory).toContain('blue_keycard');
        expect(s.flagSets).toHaveProperty('secrets');
        expect(s.flags).toMatchObject({ attract_demo: true });
    });

    it('DOOM-12: follows the numbers as the demo plays', () => {
        const health = (h: number) =>
            readCounter(decodeDoomSnapshot(raw({ ...DEMO, health: h })), 'health');
        expect([health(100), health(64)]).toEqual([100, 64]);
    });

    it("DOOM-12: shows the level's live monsters, as in play, and the demo's kill count", () => {
        const imp: RawThing = {
            addr: 0xa00000n,
            x: 320 * FIXED,
            y: -128 * FIXED,
            z: 0,
            angle: 0,
            doomednum: 3001,
            flags: O.mf.countKill,
            health: 60,
            fullHealth: 60,
            awake: null,
            spawn: { x: 320, y: -128, type: 3001 },
        };
        const dead = { ...imp, addr: 0xb00000n, health: 0, flags: O.mf.countKill | O.mf.corpse };
        const s = decodeDoomSnapshot(raw({ ...DEMO, things: [imp, dead], kills: 7 }));
        expect(s.enemies).toEqual([
            { id: 'mobj_a00000', label: 'Imp', x: 320, y: 0, z: -128, headingDeg: 0, health: { left: 60, full: 60 } },
        ]);
        expect(readCounter(s, 'kills')).toBe(7);
    });

    it('has no position while the demo marine has no map object', () => {
        const s = decodeDoomSnapshot(raw({ ...DEMO, mobj: null }));
        expect(s.locationId).toBe('doom.e2m3');
        expect(s.position).toBeNull();
    });

    it("says it's watching the game's demo in the status strip, with no ratios", () => {
        expect(pack.ui?.statusStrip?.(demo())).toEqual({
            label: 'E2M3',
            detail: "Watching the game's demo",
        });
    });

    it("tells the AI the demo is playing, and nothing the demo's marine reads", () => {
        expect(pack.describeState?.(demo())).toEqual([
            "a demo of the game is playing E2M3; the player isn't playing",
        ]);
    });

    it("reads the item and secret pins as the demo's marine has them", () => {
        const s = demo();
        const ctx = createEvaluationContext(pack.catalogue, s);
        expect(evaluate({ flag: 'item_64_96_2011' }, s, ctx)).not.toBe('unknown');
        expect(evaluate({ bit: { set: 'secrets', index: 0, mask: 1 } }, s, ctx)).toBe('met');
    });
});

describe('decodeDoomSnapshot', () => {
    it('decodes a player in a level', () => {
        const s = decodeDoomSnapshot(raw());
        expect(s.phase).toBe('in_stage');
        expect(s.locationId).toBe('doom.e1m3');
        expect(s.difficulty).toBe('uv');
        expect(s.position).toEqual({ x: 300, y: 8, z: -700, headingDeg: 90 });
        expect(s.inventory).toEqual(['blue_keycard', 'red_skull', 'fist', 'pistol', 'shotgun']);
        expect(s.equipped).toBe('shotgun');
        expect(s.counters).toMatchObject({
            health: 87,
            kills: 10,
            killsTotal: 40,
            secretsLeft: 3,
            levelSeconds: 75,
            shells: 12,
            shellsMax: 50,
        });
    });

    it.each([
        [{ gamestate: O.gamestate.level, menuActive: 1 }, 'paused'],
        [{ gamestate: O.gamestate.intermission }, 'cutscene'],
        [{ gamestate: O.gamestate.finale }, 'cutscene'],
        [{ gamestate: O.gamestate.demoscreen }, 'title'],
    ])('%o → %s', (over, phase) => expect(decodeDoomSnapshot(raw(over)).phase).toBe(phase));

    it('has no position without a map object, and no skill outside the known range', () => {
        const s = decodeDoomSnapshot(raw({ mobj: null, skill: 9 }));
        expect(s.position).toBeNull();
        expect(s.difficulty).toBeUndefined();
    });

    it('adds the backpack when carried', () => {
        expect(decodeDoomSnapshot(raw({ backpack: 1 })).inventory).toContain('backpack');
    });
});

describe('found secrets', () => {
    const { secret, wasSecret } = O.secf;
    /* sector 0 plain, 1 found, 2 not yet found, 9 found */
    const flags = [0, wasSecret, secret | wasSecret, 0, 0, 0, 0, 0, 0, wasSecret];

    it('sets a bit only for secret sectors already entered', () => {
        expect(foundSecretsBitset(flags)).toEqual([0b10, 0b10]);
    });

    it('drives a secret pin collectedBy condition', () => {
        const s = decodeDoomSnapshot(raw({ sectorFlags: flags }));
        expect(evaluate({ bit: { set: 'secrets', index: 9 >> 3, mask: 1 << (9 & 7) } }, s)).toBe(
            'met',
        );
        expect(evaluate({ bit: { set: 'secrets', index: 0, mask: 1 << 2 } }, s)).toBe('unmet');
    });
});

describe('doom pack', () => {
    it('shows level stats in the status strip', () => {
        const strip = pack.ui?.statusStrip?.(decodeDoomSnapshot(raw()));
        expect(strip).toEqual({
            label: 'E1M3',
            detail: 'Kills 10/40 · Items 3/20 · Secrets 1/4',
            detailShort: 'K 10/40 · I 3/20 · S 1/4',
            right: '1:15',
        });
    });

    it('offers a secrets hint only while secrets remain, and key-door chips for held keys', () => {
        const ids = (r: DoomRawSnapshot) => {
            const state = decodeDoomSnapshot(r);
            const ctx = createEvaluationContext(pack.catalogue, state);
            return getActiveChips(pack.catalogue, state, { location: 'E1M3' }, ctx).map(c => c.id);
        };
        expect(ids(raw())).toEqual(
            expect.arrayContaining(['secrets_left', 'use_blue_keycard', 'use_red_skull']),
        );
        expect(ids(raw({ secrets: 4 }))).not.toContain('secrets_left');
        expect(ids(raw())).not.toContain('use_yellow_keycard');
    });

    /* in one game or the other: Freedoom's twins (names.ts) come only from a Freedoom game */
    it('every catalogue item is an id the decoder can emit', () => {
        const held = (['doom', 'freedoom'] as const).flatMap(names => {
            const all = decodeDoomSnapshot(
                raw({ names, cards: Array(6).fill(1), weaponOwned: Array(9).fill(1), backpack: 1 }),
            );
            if (!all.inventory) throw new Error('a player in a level has an inventory');
            return all.inventory;
        });
        expect(pack.catalogue.items.map(i => i.id).filter(id => !held.includes(id))).toEqual([]);
    });

    it('every catalogue counter is emitted', () => {
        const counters = (['doom', 'freedoom'] as const).map(
            names => decodeDoomSnapshot(raw({ names })).counters ?? {},
        );
        expect(
            pack.catalogue.counters.filter(c => counters.every(read => read[c.id] === undefined)),
        ).toEqual([]);
    });
});

/* a placed thing still lying in the level (MF_SPECIAL, spawned by the map) */
function placed(type: number, x = 64): RawThing {
    return {
        addr: BigInt(0x1000 + x),
        x: x * FIXED,
        y: 0,
        z: 0,
        angle: 0,
        doomednum: type,
        flags: O.mf.special,
        health: 1000,
        fullHealth: null,
        awake: null,
        spawn: { x, y: 0, type },
    };
}

describe("the level guide's flags", () => {
    const flagsOf = (over: Partial<DoomRawSnapshot> = {}) => decodeDoomSnapshot(raw(over)).flags;
    const { wasSecret, secret } = O.secf;

    it('DOOM-15: each key held or not, named by the map', () => {
        /* cards: blue keycard and red skull held (raw()'s defaults) */
        expect(flagsOf()).toMatchObject({
            'doom.e1m3.key_done.blue_keycard': true,
            'doom.e1m3.key_done.yellow_keycard': false,
            'doom.e1m3.key_done.red_keycard': false,
            'doom.e1m3.key_done.blue_skull': false,
            'doom.e1m3.key_done.yellow_skull': false,
            'doom.e1m3.key_done.red_skull': true,
        });
        expect(flagsOf({ map: 4 })).toHaveProperty('doom.e1m4.key_done.blue_keycard', true);
        expect(flagsOf({ map: 4 })).not.toHaveProperty('doom.e1m3.key_done.blue_keycard');
    });

    it('DOOM-15: every key row stays done on the tally screen, where the game has taken the keys', () => {
        const tally = flagsOf({ gamestate: O.gamestate.intermission, cards: [0, 0, 0, 0, 0, 0] });
        expect(tally).toMatchObject({
            'doom.e1m3.key_done.blue_keycard': true,
            'doom.e1m3.key_done.red_skull': true,
        });
        const playing = flagsOf({ cards: [0, 0, 0, 0, 0, 0] });
        expect(playing).toHaveProperty('doom.e1m3.key_done.blue_keycard', false);
    });

    it('DOOM-15: each secret sector found or not, and no flag for a sector that is no secret', () => {
        const flags = flagsOf({ sectorFlags: [0, wasSecret, wasSecret | secret, 0] });
        expect(flags).toHaveProperty('doom.e1m3.secret_found.1', true);
        expect(flags).toHaveProperty('doom.e1m3.secret_found.2', false);
        expect(flags).not.toHaveProperty('doom.e1m3.secret_found.0');
        expect(flags).not.toHaveProperty('doom.e1m3.secret_found.3');
    });

    it.each([
        [O.gamestate.level, false],
        [O.gamestate.intermission, true],
        [O.gamestate.finale, true],
    ])('DOOM-15: gamestate %i: the map finished is %s', (gamestate, finished) => {
        expect(flagsOf({ gamestate })).toHaveProperty('doom.e1m3.finished', finished);
    });

    it("DOOM-14: which colours of key still lie in the level, a skull key's too", () => {
        expect(flagsOf({ things: [placed(40), placed(6, 96)] })).toMatchObject({
            blue_key_lying: true,
            yellow_key_lying: true,
            red_key_lying: false,
        });
        /* a key the player dropped in co-op isn't the map's: not placed, not lying */
        const dropped = { ...placed(13), spawn: { x: 0, y: 0, type: 0 } };
        expect(flagsOf({ things: [dropped] })).toHaveProperty('red_key_lying', false);
        /* nor one the engine no longer counts as a pickup (MF_SPECIAL cleared) */
        expect(flagsOf({ things: [{ ...placed(13), flags: 0n }] })).toHaveProperty(
            'red_key_lying',
            false,
        );
    });

    it.each(TITLE_ROWS)('DOOM-15: streams none of them in %o', over => {
        const keys = Object.keys(
            flagsOf({ ...over, sectorFlags: [wasSecret], things: [placed(5)] }),
        );
        expect(keys.filter(k => k !== 'attract_demo')).toEqual([]);
    });

    it("DOOM-15: streams the demo's level guide as it plays a level", () => {
        expect(flagsOf({ ...DEMO, things: [placed(5)] })).toHaveProperty('blue_key_lying', true);
    });
});

describe("the level guide's chips", () => {
    const chipIds = (over: Partial<DoomRawSnapshot>) => {
        const state = decodeDoomSnapshot(raw(over));
        const ctx = createEvaluationContext(pack.catalogue, state);
        return getActiveChips(pack.catalogue, state, { location: 'E1M3' }, ctx).map(c => c.id);
    };
    const NO_KEYS = [0, 0, 0, 0, 0, 0];

    it('DOOM-14: asks where a key is while one lies in the level and the player has none of its colour', () => {
        expect(chipIds({ cards: NO_KEYS, things: [placed(5)] })).toContain('find_blue_key');
        const labelOf = (id: string) => pack.catalogue.chips.find(c => c.id === id)?.label;
        expect(labelOf('find_blue_key')).toBe('Where is the blue key?');
        expect(labelOf('use_blue_keycard')).toBe('Which door needs the Blue Keycard?');
        expect(labelOf('find_exit')).toBe('How do I reach the exit?');
        /* the blue skull key held: the blue doors already open */
        expect(chipIds({ cards: [0, 0, 0, 1, 0, 0], things: [placed(5)] })).not.toContain(
            'find_blue_key',
        );
        /* none lying: taken, or the map has none */
        expect(chipIds({ cards: NO_KEYS, things: [] })).not.toContain('find_blue_key');
    });

    it.each([...TITLE_ROWS, DEMO])('DOOM-14: asks where no key is in %o', over => {
        expect(chipIds({ ...over, cards: NO_KEYS, things: [placed(5)] })).not.toContain(
            'find_blue_key',
        );
    });
});

describe('co-op partners (DOOM-16)', () => {
    /* made-up positions, one per marine, apart from the player's own */
    const marine = (slot: number, x: number) => ({
        slot,
        mobj: { x: x * FIXED, y: 64 * FIXED, z: 0, angle: 0 },
    });
    const two = [marine(1, 100), marine(2, 200)];

    it.each([
        ['in play', {}],
        ["in an attract demo's co-op reel", DEMO],
    ])('DOOM-16: each other marine is a partner in the level, %s', (_name, over) => {
        const s = decodeDoomSnapshot(raw({ ...over, others: two }));
        expect(s.partners).toEqual([
            {
                player: 2,
                locationId: s.locationId,
                position: { x: 100, y: 0, z: 64, headingDeg: 0 },
            },
            {
                player: 3,
                locationId: s.locationId,
                position: { x: 200, y: 0, z: 64, headingDeg: 0 },
            },
        ]);
        expect(s.locationId).not.toBe('title');
    });

    it('DOOM-16: a reel stays the title and keeps the demo flag with its partners', () => {
        const s = decodeDoomSnapshot(raw({ ...DEMO, others: two }));
        expect(s.phase).toBe('title');
        expect(s.flags).toMatchObject({ attract_demo: true });
    });

    it('DOOM-16: numbers marines by their slot, counting the local player as Player 1', () => {
        const numbers = (consolePlayer: number, slots: number[]) =>
            decodeDoomSnapshot(
                raw({ consolePlayer, others: slots.map(slot => marine(slot, slot * 10)) }),
            ).partners?.map(p => p.player);
        expect(numbers(0, [1, 3])).toEqual([2, 4]);
        expect(numbers(2, [0, 1, 3])).toEqual([2, 3, 4]);
    });

    it('DOOM-16: a marine with no map object is in the level, with no position', () => {
        const s = decodeDoomSnapshot(raw({ others: [{ slot: 1, mobj: null }] }));
        expect(s.partners).toEqual([{ player: 2, locationId: s.locationId }]);
    });

    it('DOOM-16: follows each marine as they move', () => {
        const xOf = (x: number) =>
            decodeDoomSnapshot(raw({ ...DEMO, others: [marine(1, x)] })).partners?.[0]?.position?.x;
        expect([xOf(100), xOf(164)]).toEqual([100, 164]);
    });

    it.each([
        ['alone', {}],
        ['between the reels', { demoPlayback: 1, gamestate: O.gamestate.demoscreen }],
        ['on the tally screen', { gamestate: O.gamestate.intermission }],
        ['in the finale', { gamestate: O.gamestate.finale }],
    ])('DOOM-16: no partners %s', (name, over) => {
        const s = decodeDoomSnapshot(raw({ ...over, others: name === 'alone' ? [] : two }));
        expect(s).not.toBeNull();
        expect(s).not.toHaveProperty('partners');
    });
});

describe("DOOM-33: a boss's fight is told by the level it's on and where the player is", () => {
    const boss = (x: number): RawThing => ({
        ...placed(3003, x),
        addr: BigInt(x),
        x: x * FIXED,
        flags: O.mf.countKill,
        awake: true,
    });
    const marked = (over: Parameters<typeof raw>[0]) =>
        decodeDoomSnapshot(raw({ things: [10, 20, 30, 40].map(boss), ...over }))
            .enemies?.filter(e => e.boss)
            .map(e => e.x);
    const E1M8 = { gamemode: O.gamemode.retail, episode: 1, map: 8 };

    it('marks a Baron on E1M8, in a demo of it too, and on no other level', () => {
        const player = { x: 100 * FIXED, y: 0, z: 0, angle: 0 };
        expect(marked({ ...E1M8, mobj: player })).toEqual([20, 30, 40]);
        expect(marked({ ...E1M8, mobj: player, demoPlayback: 1 })).toEqual([20, 30, 40]);
        expect(marked({ ...E1M8, map: 7 })).toEqual([]);
        expect(marked({ ...E1M8, gamemode: O.gamemode.commercial })).toEqual([]);
    });
});
