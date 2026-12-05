#!/bin/sh
# Plays a Doom campaign from Steam's DOOM + DOOM II re-release WADs in dsda-doom, through the
# GameSlate wrapper (so the daemon can read it). Installed on the PC as ~/Games/Doom/play.sh.
#
#   play.sh <campaign> [%command%]     e.g. as a Steam launch option: ~/Games/Doom/play.sh doom %command%
#
# The campaign → WAD list below mirrors DOOM_CAMPAIGNS in games/doom/campaigns.ts (this runs on the
# PC without Node's help); the live map ids come from these file names, so keep them in step.
set -e
R="$HOME/.local/share/Steam/steamapps/common/Ultimate Doom/rerelease"
case "${1:-doom}" in
    doom) set -- -iwad "$R/doom.wad" ;;
    doom2) set -- -iwad "$R/doom2.wad" ;;
    tnt) set -- -iwad "$R/tnt.wad" ;;
    plutonia) set -- -iwad "$R/plutonia.wad" ;;
    nerve) set -- -iwad "$R/doom2.wad" -file "$R/nerve.wad" ;;
    masterlevels) set -- -iwad "$R/doom2.wad" -file "$R/masterlevels.wad" ;;
    sigil) set -- -iwad "$R/doom.wad" -file "$R/sigil.wad" ;;
    sigil2) set -- -iwad "$R/doom.wad" -file "$R/sigil2.wad" ;;
    id1) set -- -iwad "$R/doom2.wad" -file "$R/id1.wad" ;;
    *) echo "unknown campaign: $1" >&2; exit 2 ;;
esac
cd "$HOME/Games/Doom"
# Gamepad on: dsda-doom ships with it off and rewrites its config on exit, so set it every launch.
CFG="$HOME/.local/share/dsda-doom/dsda-doom.cfg"
[ -f "$CFG" ] && sed -i "s/^use_game_controller .*/use_game_controller             1/" "$CFG"
exec "$HOME/.local/share/gameslate/node/bin/node" "$HOME/.local/share/gameslate/gameslate.mjs" \
    run -- "$HOME/Games/Doom/dsda-doom" "$@"
