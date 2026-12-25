/*
 * Chocolate Doom for WebAssembly (cloudflare/doom-wasm at 65e0d3ae, with the demo's engine patch:
 * `boolean` is an int in every file), wasm32: pointers are 4 bytes, so these are not the
 * dsda-doom x86-64 values of offsets.ts.
 *
 * Every number is printed by tools/probe-offsets-wasm32.c, compiled by emcc 3.1.74 against that
 * source's own headers (sizeof/offsetof of the real structs, the enum values). The probe has two
 * translation units and prints sizeof(player_t) in both: upstream's differ (268 and 288, because
 * `boolean` is a bool in one and an enum in the other), which is why the patch is part of this
 * table's identity. They were then checked against the running engine (Freedoom 1, E1M1, a
 * browser): health 100, pistol readied with 50 of 200 bullets, fist and pistol owned, the
 * thinker walk finding 29 monsters and 49 items where the game's own totals say 29 and 49.
 *
 * Globals are not found by name here: the engine's build writes where each lives (the linker's
 * map) into engine.json, next to the sha256 of the wasm these offsets belong to. A function
 * pointer is a table index in WebAssembly, so the page asks the engine which index marks a map
 * object (`gs_mobj_thinker`).
 */
/** The sha256 of the wasm these offsets were checked against (the core's engine build, pinned there). */
export const CHOCOLATE_DOOM_WASM32_BUILD =
    'd7571049a9455d37f275caf452832f9fee9fc7d7802128c2beffe7d9011eb2ce';

export const CHOCOLATE_DOOM_WASM32 = {
    symbols: [
        'players',
        /* boolean (an int, with the patch) playeringame[MAXPLAYERS]: non-zero for each player in
         * the game; the engine's link map puts it 16 bytes before players (2026-12-20) */
        'playeringame',
        'consoleplayer',
        'gamestate',
        'gameepisode',
        'gamemap',
        'gameskill',
        'leveltime',
        'totalkills',
        'totalitems',
        'totalsecret',
        'sectors',
        'numsectors',
        'menuactive',
        'demoplayback',
        'thinkercap',
        'gametic',
        /* the table index that marks a thinker as a map object: the engine says it (gs_mobj_thinker) */
        'P_MobjThinker',
    ],
    player: {
        sizeof: 288,
        mo: 0,
        playerstate: 4,
        health: 40,
        armorpoints: 44,
        armortype: 48,
        powers: 52,
        /* boolean (int) cards[NUMCARDS=6] */
        cards: 76,
        backpack: 100,
        readyweapon: 120,
        /* int weaponowned[NUMWEAPONS=9] */
        weaponowned: 128,
        /* int ammo[NUMAMMO=4] */
        ammo: 164,
        maxammo: 180,
        killcount: 212,
        itemcount: 216,
        secretcount: 220,
    },
    mobj: {
        sizeof: 156,
        /* fixed_t (16.16) */
        x: 12,
        y: 16,
        z: 20,
        /* angle_t: full circle = 2^32, 0 = east, counter-clockwise */
        angle: 32,
        type: 88,
        /* mobjinfo_t *info */
        info: 92,
        /* int flags (32 bits here, 64 in dsda-doom) */
        flags: 104,
        health: 108,
        /* mapthing_t spawnpoint: short x (+0), short y (+2), short type (+6) */
        spawnpoint: 140,
    },
    /* thinker_t: prev, next, function (a table index): sizeof 12 */
    thinker: { sizeof: 12, next: 4, function: 8 },
    /* mobjinfo_t: int doomednum first, int spawnstate, int spawnhealth (2026-12-25: the same probe,
     * emcc on the same source) */
    mobjinfo: { doomednum: 0, spawnhealth: 8, readBytes: 12 },
    mf: { special: 0x1, corpse: 0x100000, countKill: 0x400000, countItem: 0x800000 },
    sector: { sizeof: 88, floorheight: 0, ceilingheight: 4, special: 14 },
    counts: { cards: 6, weapons: 9, ammo: 4, powers: 6 },
    /* MAXPLAYERS: the length of players[] and playeringame[]; sizeof(players) 1152 = 4 * 288 */
    maxPlayers: 4,
    playeringameEntryBytes: 4,
} as const;
