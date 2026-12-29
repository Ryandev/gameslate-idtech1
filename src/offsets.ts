/*
 * dsda-doom v0.30.1 (commit 8ed581ad5c868b4dba1c39eb21d29e4ddbed9fad), x86-64 Linux, and v0.30.2
 * (f981b6d7b04bc6e513fe3aa49a65f006fd7eef68), whose probe prints the same.
 * Every value printed by tools/probe-offsets.c compiled against that commit's headers
 * (gcc 13.3, -m64): offsetof/sizeof of the real structs, and the enum values.
 *
 * Globals are resolved by symbol name, so the binary must keep its symbol table (one that isn't
 * stripped). The build ids are pinned in source.ts.
 *
 * The project's own AppImages (2026-12-29): each tag, compiled as its CI workflow does (Ubuntu
 * 22.04, gcc 11.4, Release) with debug info added, gives the download's own code, data and symbol
 * table byte for byte (.text, .rodata, .data, .data.rel.ro, .eh_frame; 0.30.2 with a run path set,
 * as its CI's SDL sets one). So that debug info describes the download: each struct below has one
 * size and one layout in every one of its 244 compile units, and the probe compiled with the same
 * flags prints every value here. How to repeat it: tools/build-official-dsda-doom.sh.
 */
export const DSDA_0_30_1 = {
    symbols: [
        'players',
        /* dboolean (int) playeringame[MAX_MAXPLAYERS]: non-zero for each player in the game
         * (2026-12-20: in the pinned build's symbol table, `B playeringame`) */
        'playeringame',
        'consoleplayer',
        'gamestate',
        'gamemode',
        'gameskill',
        'gameepisode',
        'gamemap',
        'leveltime',
        /* int gametic: runs on in the menus, where leveltime waits, and no save sets it back
         * (2026-12-24: in the pinned build's symbol table) */
        'gametic',
        'totalkills',
        'totalitems',
        'totalsecret',
        'sectors',
        'numsectors',
        /* line_t *lines, int numlines (2026-12-23: in the pinned build's symbol table) */
        'lines',
        'numlines',
        /* side_t *sides, int numsides (likewise) */
        'sides',
        'numsides',
        'menuactive',
        /* dboolean (int): non-zero while a demo plays (the title screen's attract demos) */
        'demoplayback',
        /* thinker_t thinkerclasscap[th_all + 1]; the all-thinkers list is thinkerclasscap[th_all] */
        'thinkerclasscap',
        /* a thinker whose function is P_MobjThinker is a map object (mobj_t) */
        'P_MobjThinker',
        /* state_t *states: a boss's state says whether it's still waiting (2026-12-25: in the pinned
         * build's symbol table) */
        'states',
        /* wad_stats_t: the player's best on each level (records.ts; 2026-12-23: in the pinned
         * build's symbol table, `B wad_stats`) */
        'wad_stats',
        /* wadfile_info_t *wadfiles, size_t numwadfiles: the files loaded, in order (w_wad.h;
         * 2026-12-23: in the pinned build's symbol table) */
        'wadfiles',
        'numwadfiles',
    ],
    player: {
        sizeof: 0x318,
        mo: 0x0,
        playerstate: 0x8,
        health: 0x2c,
        armorpoints: 0x30,
        armortype: 0x40,
        powers: 0x44,
        /* dboolean (int) cards[NUMCARDS=11]; Doom uses the first 6 */
        cards: 0x74,
        backpack: 0xa0,
        readyweapon: 0xc4,
        /* dboolean weaponowned[NUMWEAPONS=9] */
        weaponowned: 0xcc,
        /* int ammo[NUMAMMO=6]; Doom uses the first 4 */
        ammo: 0xf0,
        maxammo: 0x108,
        killcount: 0x130,
        itemcount: 0x134,
        secretcount: 0x138,
    },
    mobj: {
        /* fixed_t (16.16) */
        x: 0x30,
        y: 0x34,
        z: 0x38,
        /* angle_t: full circle = 2^32, 0 = east, counter-clockwise */
        angle: 0x50,
        /* mobjtype_t (4 bytes) */
        type: 0x9c,
        /* mobjinfo_t *info */
        info: 0xa0,
        /* state_t *state */
        state: 0xb0,
        /* uint_64_t flags */
        flags: 0xb8,
        health: 0xc4,
        /* mapthing_t spawnpoint (at 0xec): fixed_t x (+0x4), y (+0x8), short type (+0x12) */
        spawnX: 0xf0,
        spawnY: 0xf4,
        spawnType: 0xfe,
        /* and fixed_t health (+0x34): what the map multiplies its health by, 1.0 but in UDMF maps;
         * 0 for one spawned in play */
        spawnHealth: 0x120,
        /* bytes read per mobj: everything above */
        readBytes: 0x124,
    },
    /* thinker_t: prev, next, function (think_t, a function pointer), … sizeof 0x30 */
    thinker: { sizeof: 0x30, next: 0x8, function: 0x10, classAll: 4 },
    /* mobjinfo_t: int doomednum first (the THINGS type number), int spawnstate, int spawnhealth */
    mobjinfo: { doomednum: 0x0, spawnstate: 0x4, spawnhealth: 0x8, readBytes: 0xc },
    /* state_t: actionf_t action, the function it runs */
    state: { sizeof: 0x80, action: 0x18 },
    /* p_mobj.h mobj flags */
    mf: {
        special: 0x1n,
        corpse: 0x100000n,
        countKill: 0x400000n,
        countItem: 0x800000n,
        /* on the player's side */
        friend: 0x400000000n,
    },
    sector: {
        sizeof: 0x158,
        flags: 0x4,
        special: 0x106,
        floorheight: 0x8,
        ceilingheight: 0xc,
        /* void *ceilingdata: what is moving the ceiling (a door open for now, too); null at rest */
        ceilingdata: 0xa0,
        /* short tag */
        tag: 0x108,
    },
    line: {
        sizeof: 0xe8,
        /* short special: cleared as a one-time line is used */
        special: 0x28,
        /* int32_t sidenum[2]: front, then back (-1 for none) */
        frontSide: 0x2c,
        backSide: 0x30,
        /* byte player_activations: how many times a player has pressed the line or walked over it,
         * whether or not it did anything (dsda_WatchLineActivation); a shot isn't counted, nor a
         * monster. Saves keep it. */
        playerActivations: 0xb0,
        /* int special_args[5]: the first is the line's tag, which a trigger finds its sectors by */
        tag: 0xb4,
    },
    /* sector_t *sector; int special: P_LoadLineDefs writes each line's own special on its front side, and nothing
     * clears it: what the line was before it was used */
    side: { sizeof: 0x68, sector: 0x10, special: 0x18 },
    /* r_defs.h: SECF_SECRET is cleared when found; SECF_WASSECRET marks it was one */
    secf: { secret: 0x40, wasSecret: 0x80 },
    /* menuactive_t (4 bytes): non-zero while a menu is open */
    menu: { inactive: 0 },
    /* gamestate_t (4 bytes) */
    gamestate: { level: 0, intermission: 1, finale: 2, demoscreen: 3 },
    /* GameMode_t (4 bytes) */
    gamemode: { shareware: 0, registered: 1, commercial: 2, retail: 3 },
    /* wadfile_info_t: char *name, wad_source_t src */
    wadfile: { sizeof: 0x10, name: 0x0, source: 0x8 },
    /* wad_source_t: the game's own WAD, and one the player added */
    wadSource: { iwad: 0, pwad: 4 },
    wadStats: { sizeof: 0x18, maps: 0x8, mapCount: 0x14 },
    /* map_stats_t: char lump[9], then ints */
    mapStats: {
        sizeof: 0x44,
        lump: 0x0,
        bestSkill: 0x14,
        totalExits: 0x24,
        bestKills: 0x2c,
        bestItems: 0x30,
        bestSecrets: 0x34,
        maxKills: 0x38,
        maxItems: 0x3c,
        maxSecrets: 0x40,
    },
    counts: { cards: 6, weapons: 9, ammo: 4, powers: 6 },
    /* MAX_MAXPLAYERS: the length of players[] and playeringame[] (Doom fills 4, Hexen 8);
     * sizeof(playeringame) 32, sizeof(players) 6336 = 8 * 0x318 */
    maxPlayers: 8,
    playeringameEntryBytes: 4,
} as const;
