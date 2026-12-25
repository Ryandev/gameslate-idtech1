/*
 * Verifies the dsda-doom struct offsets in ../offsets.ts (.claude/rules/memory-offsets.md).
 *
 *   git clone --depth 1 --branch v0.30.1 https://github.com/kraflab/dsda-doom.git
 *   mkdir stub && touch stub/config.h
 *   gcc -O2 -m64 -Istub -Idsda-doom/prboom2/src -o probe probe-offsets.c && ./probe
 *
 * -O2 drops header inline functions that would otherwise need the engine to link.
 */
#include <stdio.h>
#include <stddef.h>
#include "doomstat.h"
#include "d_player.h"
#include "r_defs.h"
#include "r_state.h"
#include "d_think.h"
#include "p_mobj.h"
#include "p_tick.h"
#include "info.h"
#include "dsda/wad_stats.h"
#include "w_wad.h"
#define O(t,f) printf("%s.%s 0x%zx\n", #t, #f, offsetof(t,f))
#define S(t) printf("sizeof %s 0x%zx\n", #t, sizeof(t))
int main(void){
  O(player_t,mo); O(player_t,playerstate); O(player_t,health); O(player_t,armorpoints); O(player_t,armortype);
  O(player_t,powers); O(player_t,cards); O(player_t,backpack); O(player_t,readyweapon); O(player_t,weaponowned);
  O(player_t,ammo); O(player_t,maxammo); O(player_t,killcount); O(player_t,itemcount); O(player_t,secretcount);
  S(player_t); S(dboolean); S(weapontype_t); S(gamestate_t); S(GameMode_t); S(menuactive_t);
  printf("mnact_inactive %d\n", mnact_inactive);
  printf("NUMARMOR %d NUMPOWERS %d NUMCARDS %d NUMWEAPONS %d NUMAMMO %d MAX_MAXPLAYERS %d\n", NUMARMOR, NUMPOWERS, NUMCARDS, NUMWEAPONS, NUMAMMO, MAX_MAXPLAYERS);
  O(mobj_t,x); O(mobj_t,y); O(mobj_t,z); O(mobj_t,angle); O(mobj_t,health);
  O(mobj_t,type); O(mobj_t,info); O(mobj_t,flags); O(mobj_t,spawnpoint); S(mobj_t);
  O(mapthing_t,x); O(mapthing_t,y); O(mapthing_t,type); O(mobjinfo_t,doomednum);
  O(mobj_t,state); O(mapthing_t,health); O(mobjinfo_t,spawnstate); O(mobjinfo_t,spawnhealth);
  O(state_t,action); S(state_t);
  printf("MF_FRIEND 0x%llx\n", (unsigned long long)MF_FRIEND);
  O(thinker_t,next); O(thinker_t,function); S(thinker_t); printf("th_all %d\n", th_all);
  printf("MF_SPECIAL 0x%llx MF_CORPSE 0x%llx MF_COUNTKILL 0x%llx MF_COUNTITEM 0x%llx\n", (unsigned long long)MF_SPECIAL, (unsigned long long)MF_CORPSE, (unsigned long long)MF_COUNTKILL, (unsigned long long)MF_COUNTITEM);
  O(sector_t,flags); O(sector_t,special); O(sector_t,floorheight); O(sector_t,ceilingheight);
  O(sector_t,ceilingdata); O(sector_t,tag); S(sector_t);
  O(line_t,special); O(line_t,sidenum); O(line_t,player_activations); O(line_t,special_args); S(line_t);
  O(side_t,sector); O(side_t,special); S(side_t);
  O(wadfile_info_t,name); O(wadfile_info_t,src); S(wadfile_info_t); S(numwadfiles);
  printf("source_iwad %d source_pwad %d\n", source_iwad, source_pwad);
  printf("SECF_SECRET 0x%x SECF_WASSECRET 0x%x\n", SECF_SECRET, SECF_WASSECRET);
  printf("GS_LEVEL %d GS_INTERMISSION %d GS_FINALE %d\n", GS_LEVEL, GS_INTERMISSION, GS_FINALE);
  printf("shareware %d registered %d commercial %d retail %d\n", shareware, registered, commercial, retail);
  printf("it_bluecard %d\n", it_bluecard);
  printf("it_yellowcard %d\n", it_yellowcard);
  printf("it_redcard %d\n", it_redcard);
  printf("it_blueskull %d\n", it_blueskull);
  printf("it_yellowskull %d\n", it_yellowskull);
  printf("it_redskull %d\n", it_redskull);
  printf("wp_fist %d\n", wp_fist);
  printf("wp_pistol %d\n", wp_pistol);
  printf("wp_shotgun %d\n", wp_shotgun);
  printf("wp_chaingun %d\n", wp_chaingun);
  printf("wp_missile %d\n", wp_missile);
  printf("wp_plasma %d\n", wp_plasma);
  printf("wp_bfg %d\n", wp_bfg);
  printf("wp_chainsaw %d\n", wp_chainsaw);
  printf("wp_supershotgun %d\n", wp_supershotgun);
  printf("am_clip %d\n", am_clip);
  printf("am_shell %d\n", am_shell);
  printf("am_cell %d\n", am_cell);
  printf("am_misl %d\n", am_misl);
  printf("pw_invulnerability %d\n", pw_invulnerability);
  printf("pw_strength %d\n", pw_strength);
  printf("pw_invisibility %d\n", pw_invisibility);
  printf("pw_ironfeet %d\n", pw_ironfeet);
  printf("pw_allmap %d\n", pw_allmap);
  printf("pw_infrared %d\n", pw_infrared);
  printf("sizeof playeringame[0] %zu sizeof playeringame %zu sizeof players %zu\n", sizeof(playeringame[0]), sizeof(playeringame), sizeof(players));
  O(wad_stats_t,maps); O(wad_stats_t,map_count); S(wad_stats_t);
  O(map_stats_t,lump); O(map_stats_t,best_skill); O(map_stats_t,total_exits); O(map_stats_t,best_kills);
  O(map_stats_t,best_items); O(map_stats_t,best_secrets); O(map_stats_t,max_kills); O(map_stats_t,max_items);
  O(map_stats_t,max_secrets); S(map_stats_t);
  return 0;
}
