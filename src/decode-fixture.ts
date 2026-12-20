import type { DoomRawSnapshot } from './decode.js';
import { DSDA_0_30_1 as O } from './offsets.js';

/* the decoder's tests' snapshot: a marine in Doom's E1M3, made-up values, `over` on top */

const FIXED = 65536;

export function rawSnapshot(over: Partial<DoomRawSnapshot> = {}): DoomRawSnapshot {
    return {
        timestamp: 0,
        campaign: 'doom',
        names: 'doom',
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
        /* made-up values, no map's player start */
        mobj: { x: 300 * FIXED, y: -700 * FIXED, z: 8 * FIXED, angle: 0x40000000 },
        consolePlayer: 0,
        others: [],
        sectorFlags: [],
        things: [],
        itemsSeen: [],
        ...over,
    };
}
