import { createEvaluationContext, evaluate, getActiveChips, readCounter } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import type { DoomRawSnapshot } from './decode.js';
import { decodeDoomSnapshot, foundSecretsBitset, mapIdFor } from './decode.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import pack from './pack.js';

const FIXED = 65536;

function raw(over: Partial<DoomRawSnapshot> = {}): DoomRawSnapshot {
    return {
        timestamp: 0,
        campaign: 'doom',
        gamestate: O.gamestate.level,
        gamemode: O.gamemode.retail,
        menuActive: 0,
        demoPlayback: 0,
        skill: 3,
        episode: 1,
        map: 3,
        levelTimeTics: 35 * 75,
        health: 87,
        armor: 50,
        cards: [1, 0, 0, 0, 0, 1],
        backpack: 0,
        readyWeapon: 2,
        weaponOwned: [1, 1, 1, 0, 0, 0, 0, 0, 0],
        ammo: [40, 12, 0, 0],
        maxAmmo: [200, 50, 300, 50],
        kills: 10,
        items: 3,
        secrets: 1,
        totalKills: 40,
        totalItems: 20,
        totalSecrets: 4,
        mobj: { x: 1056 * FIXED, y: -3616 * FIXED, z: 8 * FIXED, angle: 0x40000000 },
        sectorFlags: [],
        things: [],
        itemsSeen: [],
        ...over,
    };
}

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

    it("falls back to the game mode's stock campaign when the port picked its own IWAD", () => {
        expect(mapIdFor(raw({ campaign: null, gamemode: O.gamemode.commercial, map: 1 }))).toBe(
            'doom2.map01',
        );
        expect(mapIdFor(raw({ campaign: null, gamemode: O.gamemode.retail }))).toBe('doom.e1m3');
    });
});

describe('the title screen demo', () => {
    /* Regression: the attract demos play real levels, which read as the player in E1M5 */
    it('reads as the title screen, not a level', () => {
        expect(decodeDoomSnapshot(raw({ demoPlayback: 1 })).phase).toBe('title');
        expect(decodeDoomSnapshot(raw()).phase).toBe('in_stage');
    });

    /* The player struct and the level there are the demo's, not the player's: unread, not empty */
    it.each([{ demoPlayback: 1 }, { gamestate: O.gamestate.demoscreen }])(
        'DOOM-02: %o leaves out everything the demo marine and its level read',
        over => {
            const s = decodeDoomSnapshot(raw(over));
            for (const field of ['inventory', 'equipped', 'counters', 'flagSets', 'enemies']) {
                expect(s).not.toHaveProperty(field);
            }
            expect(s.flags).toEqual({});
            expect(s.position).toBeNull();
            expect(readCounter(s, 'health')).toBeUndefined();
        },
    );

    /* Regression: the title's locationId and difficulty were the attract demo's map and skill */
    it.each([{ demoPlayback: 1 }, { gamestate: O.gamestate.demoscreen }])(
        'DOOM-01: %o is at the title, with no difficulty, not in the demo\'s map',
        over => {
            const s = decodeDoomSnapshot(raw({ ...over, episode: 1, map: 5, skill: 2 }));
            expect(s.locationId).toBe('title');
            expect(s).not.toHaveProperty('difficulty');
        },
    );

    /* The strip needs the kill counters, which the title leaves out: no "TITLE" label with a demo's ratios */
    it.each([{ demoPlayback: 1 }, { gamestate: O.gamestate.demoscreen }])(
        '%o shows no status strip',
        over => expect(pack.ui?.statusStrip?.(decodeDoomSnapshot(raw(over)))).toBeNull(),
    );

    it('DOOM-03: offers no "Where is the exit?" chip on the title', () => {
        const chipIds = (r: DoomRawSnapshot) => {
            const state = decodeDoomSnapshot(r);
            const ctx = createEvaluationContext(pack.catalogue, state);
            return getActiveChips(pack.catalogue, state, { location: 'E1M5' }, ctx).map(c => c.id);
        };
        expect(chipIds(raw({ demoPlayback: 1 }))).toEqual([]);
        expect(chipIds(raw())).toContain('find_exit');
    });

    it('reads the same snapshot as the player when no demo plays', () => {
        const s = decodeDoomSnapshot(raw());
        expect(s.counters).toMatchObject({ health: 87, armor: 50, shells: 12, kills: 10 });
        expect(s.flagSets).toHaveProperty('secrets');
        expect(s).toHaveProperty('enemies');
        expect(s.position).not.toBeNull();
    });

    it('reads a held key as unknown there, not as missing', () => {
        const s = decodeDoomSnapshot(raw({ demoPlayback: 1 }));
        const ctx = createEvaluationContext(pack.catalogue, s);
        expect(evaluate({ has: 'blue_keycard' }, s, ctx)).toBe('unknown');
    });

    it.each([
        { gamestate: O.gamestate.intermission },
        { gamestate: O.gamestate.level, menuActive: 1 },
    ])(
        '%o still reads what the player holds',
        over => expect(decodeDoomSnapshot(raw(over)).inventory).toContain('blue_keycard'),
    );
});

describe('decodeDoomSnapshot', () => {
    it('decodes a player in a level', () => {
        const s = decodeDoomSnapshot(raw());
        expect(s.phase).toBe('in_stage');
        expect(s.locationId).toBe('doom.e1m3');
        expect(s.difficulty).toBe('uv');
        expect(s.position).toEqual({ x: 1056, y: 8, z: -3616, headingDeg: 90 });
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

    it('every catalogue item is an id the decoder can emit', () => {
        const all = decodeDoomSnapshot(
            raw({ cards: Array(6).fill(1), weaponOwned: Array(9).fill(1), backpack: 1 }),
        );
        const held = all.inventory;
        if (!held) throw new Error('a player in a level has an inventory');
        expect(pack.catalogue.items.map(i => i.id).filter(id => !held.includes(id))).toEqual([]);
    });

    it('every catalogue counter is emitted', () => {
        const state = decodeDoomSnapshot(raw());
        expect(pack.catalogue.counters.filter(c => state.counters?.[c.id] === undefined)).toEqual(
            [],
        );
    });
});
