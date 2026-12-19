/* The second translation unit of tools/probe-offsets-wasm32.c: no <stdbool.h> before the engine's
 * headers, so what `boolean` is here is the engine's own choice. */
#include "doomdef.h"
#include "d_player.h"
#include "p_mobj.h"
#include "r_defs.h"

unsigned tu_sizeof_player(void) { return (unsigned)sizeof(player_t); }
unsigned tu_sizeof_mobj(void) { return (unsigned)sizeof(mobj_t); }
unsigned tu_sizeof_sector(void) { return (unsigned)sizeof(sector_t); }
