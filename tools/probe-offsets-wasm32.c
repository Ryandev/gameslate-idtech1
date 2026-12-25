/*
 * Prints the layout of Chocolate Doom's structs as the WebAssembly build (cloudflare/doom-wasm,
 * wasm32: 4-byte pointers) lays them out: sizeof and offsetof of the real structs, and the enum
 * values src/offsets-wasm32.ts holds. Compiled against the engine's own headers, never typed in.
 *
 *   emcc -sENVIRONMENT=node -DHAVE_CONFIG_H -I<src> -I<src>/doom -I<folder with config.h> \
 *     tools/probe-offsets-wasm32.c tools/probe-offsets-wasm32-tu.c -o probe.js && node probe.js
 *
 * This file includes <stdbool.h> first and the other translation unit does not: the engine's own
 * `boolean` was a bool in one and an enum in the other (so structures had two sizes), which the
 * demo's engine patch ends by making it an int; the two sizes are printed and must match.
 */
#include <stdbool.h>
#include <stddef.h>
#include <stdio.h>

#include "doomdef.h"
#include "d_player.h"
#include "info.h"
#include "p_mobj.h"
#include "p_tick.h"
#include "r_defs.h"
#include "doomstat.h"

extern unsigned tu_sizeof_player(void);
extern unsigned tu_sizeof_mobj(void);
extern unsigned tu_sizeof_sector(void);

#define P(name, value) printf("%s=%u\n", name, (unsigned)(value))
#define OFF(type, field) P(#type "." #field, offsetof(type, field))

int main(void)
{
    P("pointer", sizeof(void *));
    P("player.sizeof", sizeof(player_t));
    P("player.sizeof.other_tu", tu_sizeof_player());
    OFF(player_t, mo);
    OFF(player_t, playerstate);
    OFF(player_t, health);
    OFF(player_t, armorpoints);
    OFF(player_t, armortype);
    OFF(player_t, powers);
    OFF(player_t, cards);
    OFF(player_t, backpack);
    OFF(player_t, readyweapon);
    OFF(player_t, weaponowned);
    OFF(player_t, ammo);
    OFF(player_t, maxammo);
    OFF(player_t, killcount);
    OFF(player_t, itemcount);
    OFF(player_t, secretcount);
    P("mobj.sizeof", sizeof(mobj_t));
    P("mobj.sizeof.other_tu", tu_sizeof_mobj());
    OFF(mobj_t, thinker);
    OFF(mobj_t, x);
    OFF(mobj_t, y);
    OFF(mobj_t, z);
    OFF(mobj_t, angle);
    OFF(mobj_t, type);
    OFF(mobj_t, info);
    OFF(mobj_t, flags);
    OFF(mobj_t, health);
    OFF(mobj_t, spawnpoint);
    P("mapthing.x", offsetof(mapthing_t, x));
    P("mapthing.y", offsetof(mapthing_t, y));
    P("mapthing.type", offsetof(mapthing_t, type));
    P("thinker.sizeof", sizeof(thinker_t));
    P("thinker.next", offsetof(thinker_t, next));
    P("thinker.function", offsetof(thinker_t, function));
    P("mobjinfo.doomednum", offsetof(mobjinfo_t, doomednum));
    P("mobjinfo.spawnhealth", offsetof(mobjinfo_t, spawnhealth));
    P("sector.sizeof", sizeof(sector_t));
    P("sector.sizeof.other_tu", tu_sizeof_sector());
    OFF(sector_t, floorheight);
    OFF(sector_t, ceilingheight);
    OFF(sector_t, special);
    P("mf.special", MF_SPECIAL);
    P("mf.corpse", MF_CORPSE);
    P("mf.countkill", MF_COUNTKILL);
    P("mf.countitem", MF_COUNTITEM);
    P("numcards", NUMCARDS);
    P("numweapons", NUMWEAPONS);
    P("numammo", NUMAMMO);
    P("numpowers", NUMPOWERS);
    P("sizeof.boolean", sizeof(boolean));
    P("maxplayers", MAXPLAYERS);
    P("playeringame.entry", sizeof(playeringame[0]));
    P("players.sizeof", sizeof(players));
    return 0;
}
