---
gameId: doom
title: Doom (idTech 1)
builds:
  - id: 4c82b6ce72a4173179c49c6b13538376fe92e3e4
    label: dsda-doom 0.30.1 (Linux x64)
    verification: live_played
  - id: d7571049a9455d37f275caf452832f9fee9fc7d7802128c2beffe7d9011eb2ce
    label: Chocolate Doom (WebAssembly, the demo page's engine)
    verification: attract_only
map:
  status: done
  assetSource: local_files
  geometry: 3d_mesh
  layers: single
  controls:
    panZoom: true
    rotate2d: true
    tilt3d: true
  player:
    position: true
    heading: true
    roomOrFloor: false
  actors:
    enemies: dots
    npcs: none
    rivalsOrPlayers: dots
  pins:
    exits: true
    collectiblesOrItems: true
    objectives: true
    pointsOfInterest: true
    autoHideCollected: true
    customNotes: true
    wayfinding: true
panels:
  vitals: [health, armor, kills, items, secrets, levelSeconds]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: rom
  missions:
    main: true
    side: false
    collectibles: false
  reference: [backstory, how_to_play, monsters]
  timelines: true
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: true
---

# Doom (idTech 1)

## Builds & Asset Extraction

- **Supported Build (`4c82b6ce…`)**: `dsda-doom` v0.30.1 on Linux x64, read at offsets verified by `src/tools/probe-offsets.c` against dsda-doom's headers. Closed-source KEX re-releases (`doom.exe`) report a clear unsupported-executable message pointing to `dsda-doom`.
- **Asset Extraction (`gameslate extract-assets doom`)**: Parses the player's own IWADs/PWADs (`DOOM.WAD`, `DOOM2.WAD`, `TNT.WAD`, `PLUTONIA.WAD`, `SIGIL`, `NRFTL`, Master Levels, Legacy of Rust, Freedoom) in the QuickJS asset sandbox to generate the inventory's pictures (each pickup's sprite from the IWADs), vector floorplans, `GS3D` 3D sector meshes + texture atlases, `NavGraph` wayfinding graphs, and categorized thing/linedef pins. Each level takes its name from its WAD (UMAPINFO, DEHACKED) or, for Doom's and Doom II's, which carry none, from the re-release's menu beside them (`Common.kpf`, `src/tools/menu-titles.ts`, DOOM-22), and the level being played builds first (DOOM-23).

## Map

- **Geometry & Camera**: WAD sector floorplans and textured 3D sector meshes (`3d_mesh`) with pan/zoom, two-finger 2D rotation, and two-finger 3D tilt (`northIsPositiveZ: true`).
- **Ground shaded by height**: the Map's Outline view (its Drawn / Outline button) draws ground at the player's own height mid grey, higher ground lighter and lower darker, moving as they climb, with the walls near their height bright and the others faint (`src/tools/heights.ts`, DOOM-28 to DOOM-30, the core's MAP-65 to MAP-92). Steps, key-coloured doors, exits and secret floors are drawn over it. The Drawn view, which the Map opens on, is the textured mesh and isn't shaded. It gives away no more than the Outline, flat or tilted (`src/tools/shown-looks.ts`, DOOM-35): closets the automap never draws are left out, a secret's floor and walls are the same purple, a hidden door looks like the wall and floor beside it, and ground reached only through a secret is plain.
- **Live Entities**: Doomguy's live `(x, y, z)` and heading, plus every live monster as an `enemies` marker, with what it has left and its full health: a hurt one has a bar under it. A boss that has noticed you has a named bar along the top (`src/things.ts`, DOOM-33): the Cyberdemon and the Spider Mastermind anywhere, the Baron of Hell on E1M8.
- **Attract demos**: while the title screen's attract demo plays a level, the Map shows that level, follows the demo's marine and shows the level's live monsters, and the status strip reads "Watching the game's demo". The plugin sends nothing else the demo reads (the `attract_demo` flag, `attractDemoState` in `src/decode.ts`, DOOM-12); the core keeps nothing from it as the player's progress (a title-phase state, sdk 0.16.1).
- **Pins & Wayfinding**: Categorized pins (Secrets, Locked Doors, Switches, Keys, Weapons, Power-ups, Health, Armor, Ammo), automatic hiding of picked-up items and discovered secret sectors (`secrets` bitset), custom map notes, and full `NavGraph` wayfinding routes. A key's pin links the doors of its colour ("Opens") and each door links back ("Opened with"); a door is tinted and routed as locked only while nothing unlocked also opens it, and a door that only a locked switch opens needs that key on the route (`src/tools/door-locks.ts`, DOOM-13, DOOM-14) A one-time switch's pin reads "Activated" once it's used (`src/switches-live.ts`, DOOM-25). A door's reads "Opened" once you've opened it, also after it has shut again, and keeps its route (`src/doors-live.ts`, DOOM-32). A lift is a way on and off at any height down to the lowest floor beside it, so one resting shut against its ceiling still is (DOOM-19, `src/tools/nav.ts`).

## Vitals, Inventory, Missions & Reference

- **Ref (the manual, DOOMREF-01 to DOOMREF-05)**: Ref opens like the game's manual (`src/manual.ts`, its text in `src/manual-text.ts`), all shown from the start. Backstory tells how the first Doom begins and stops at the base's door on Phobos: where you start, the gates, Deimos, who you are and the UAC; in a Freedoom game it says that Freedoom's levels come with no story, in Doom's that the later games' setups are left out (each opens where an earlier game ends). How to Play goes in the order a new player meets things: New Game's episodes and the five skill levels, the controls the 1993 release and `dsda-doom` share, doors, switches and keys, the seven weapon slots and their ammo, health and armour pickups with their amounts, the power-ups and how long each lasts, dangers and infighting, secrets, the exit's tally and dying and saving. The skill levels, keys, weapons, ammo, health and power-ups are written in each game's own names (`src/names.ts`), and only those of the game being played are drawn (a `when` on `state.variant`, sdk 0.34.0): Doom's Pistol, or Freedoom's Handgun. With no game's state read both are there, titled "Weapons in Doom" and "Weapons in Freedoom".

- **Ref (the monsters)**: a Monsters section built from the player's own WADs (`src/tools/bestiary.ts`, DOOM-17): every kind of monster their levels place on a single-player skill, in the cast's order, named as the game being played names it (Freedoom's IWADs by Freedoom's own names, never Doom's: `src/monsters.ts`), each with its front-facing sprite, its health, speed and pain chance from the engine's table, what it drops, its card's Where (every level it's placed on and, where a skill group leaves some out, which) and its Tip. The manuals name the monsters, so every one is named at every spoiler level; below Everything, its Where waits behind a Reveal (DOOM-20). The Map's live dots take the same names, so a dot's card shows its facts and its picture. A Bosses chip narrows the list to the kinds the engine names as an episode's last fight (DOOM-34).

- **Missions (the level guide)**: each level's objectives card, built from the player's own WAD (`src/tools/guide.ts`, DOOM-13): the keys in the order the map's route graph lets the player take them, those the exit needs first, each with how many doors it opens ("Get the Blue Keycard (opens 2 doors)"); the exit and any secret exit with the keys each needs ("Reach the exit (needs the blue and yellow keys)"); and one row per secret, placed by its pin ("Find secret 2 of 4, about 8 m south-west of the Stimpack"). The key and exit rows' "On Map" shows their pins. Rows tick from flags naming the map (`src/guide-flags.ts`, DOOM-15): a key while held (and on the tally screen, where the game has taken it), a secret once found, the exit on the tally screen. A key placed on some skills only is a row on those skills only.

- **Missions (your best on each level)**: under Main Quests, every level of the campaign with the most kills, items and secrets you've finished it with, on the hardest skill you finished it on, and whether that is 100% (`src/records.ts`, DOOM-24). A level you've finished, or are playing, goes by its name from your own files ("E1M1: Its Name"); one still ahead shows its number alone (DOOM-31). `dsda-doom` keeps these itself (`wad_stats`, its `stats.txt`), so levels finished before GameSlate was installed count, and a demo's run never does. The AI is told how many are finished and how many are short of 100%.

- **Vitals & Status Strip**: Automap status strip (`Kills 3/24 · Items 1/5 · Secrets 0/2` + level clock; `K`, `I`, `S` on a narrow strip, and a ratio not read left out), health %, armor %, and active skill level as the game names it (Doom's `I'm Too Young To Die` … `Nightmare!`, Freedoom's `Please Don’t Kill Me!` … `MAYHEM!`: `src/names.ts`, DOOM-18).
- **Inventory**: 3×3 Weapons grid (with active weapon `equipped`), 3×2 Keycards & Skull Keys grid, Ammo counters (`bullets`, `shells`, `rockets`, `cells` vs max), Backpack, and level ratios. Each is named as the game being played names it (`src/names.ts`, DOOM-18): on Freedoom's IWADs the Handgun, Ripsaw, Pump-action Shotgun, Blue Passcard, Blue Skeleton Key, Missiles and Energy, never Doom's names. The decoder sends whose names as `state.variant` (the title's state too), and each thing Freedoom names apart is its own item or counter (`freedoom_pistol`), drawn only in a Freedoom game; the Map's item pins, the level guide's key rows, the secrets placed by an item, the key chips and the asset list's notes take the same names. Every weapon, key, the Backpack and each Ammo card shows its pickup's own picture, built from the player's IWAD (`src/icons.ts`, `src/tools/icons.ts`) on light stone slots so it reads (DOOM-08, DOOM-10).
- **AI**: Live level/health/armour/secret facts (each only when read), wayfind routing, and the guide's chips (DOOM-14): "Where is the blue key?" while a key of that colour lies in the level and none is held, "Which door needs the Blue Keycard?" while it's held, "How do I reach the exit?", and the remaining-secrets hint. The AI answers from the pins' links and the objectives; without it, the Map's cards and Missions' "On Map" give the same facts.

## Limitations

- **Not tracked:** an item picked up before GameSlate attached to the level shows as not tracked, not collected: the live source marks an item pin collected only once it has seen that item in the level and then seen it gone (`itemFlags`, `src/things.ts`).
- **Not tracked:** on the title screen and while its attract demos play (or a demo started with `-playdemo`), the inventory, the held weapon, the vitals, ammo (whose card is left out there: it shows only the game's own kinds, DOOM-18) and level ratios, the difficulty, the item and secret flags read "Not tracked", and so do the monsters on the title between the reels (a demo playing a level shows its live monsters, DOOM-12): the player struct and the level there are the demo's, not the player's (`runFields`, `src/decode.ts`). Between the demos' reels the location is `title`, with no map and no position (`TITLE_LOCATION_ID`, `src/campaigns.ts`).
- **Not tracked:** a switch that works again and again never shows as pressed (`src/switches-live.ts`, DOOM-25), and on the demo page's engine no switch or door is marked.
- **Not tracked:** a door that shuts again and was opened before GameSlate saw the level isn't marked if it is locked, or is opened again and again by a line you walk over, a two-sided switch or a wall you shoot, until it's next seen open: the game counts a press that did nothing the same, and shots not at all (`src/doors-live.ts`, DOOM-32). Nor is one opened by a one-time trigger that shares its side with another kind of line (a packed WAD).
- **Not tracked:** what is open or used on the way: the Map's routes take every door, switch and walk-over line as already used, whatever its pin says.
- **Not tracked:** a lift, a rising floor or a lowering wall is shaded at the height the level starts with, even once it has moved; a shut door or pillar sunk below everything beside it is shaded at the lowest floor beside it (`shadedFloors`, `src/tools/heights.ts`, DOOM-29).
- **Not tracked:** which exit the player took: the exit row ticks on the tally screen after either exit, since the live source reads no field that tells them apart (`levelFinishedFlag`, `src/guide-flags.ts`).
- **Not tracked:** which monsters the player has met: the game keeps no record, so Ref's Monsters carry no met mark, and below the Everything spoiler level each one's levels wait behind a Reveal (DOOM-20).
- **Not tracked:** kills on a level finished only on Nightmare: the engine doesn't count them, so the list leaves them out (DOOM-24). On the demo page's engine there is no list at all: it keeps no such table.
- **Not shown:** the Outline view doesn't mark floors that hurt (nukage, lava): only the Drawn view shows them, by their own textures, and not inside a secret or past one (DOOM-35). Nor is a secret room's floor shaded: it stays purple.
- **Not shown:** items dropped during play (a zombie's clip, a shotgun guy's shotgun) have no pins: pins come from the map's placed THINGS only.
- **Not shown:** multiplayer-only items, and items placed on no single-player skill, have no pins (`skillGate`, `src/tools/pins.ts`).
- **Not shown:** the map doesn't name the room or sector the player is in (front matter: `roomOrFloor: false`). Co-op's other marines, an attract demo's co-op reels included, are drawn as Player 2 and up (DOOM-16); deathmatch's are too, as partners, since the game doesn't tell a rival from a partner.
- **Not shown:** Ref has no Story So Far: the pack reads no save, only the level being played, and a part opened by the live level would close again on the title. So the Backstory tells only the first Doom's setup, up to the base's door, and neither Doom II's, Final Doom's nor the add-ons' setups (each would tell how an earlier game ends). A gate that stays open would need the levels finished: `dsda-doom` 0.30.1 does keep a count of exits per map, which Missions reads (`wad_stats`, DOOM-24), but nothing gates a Backstory part on it yet.
- **Not shown:** How to Play gives no keys for moving and turning: the 1993 release and `dsda-doom` 0.30.1's defaults differ there, so it names only the keys the two share and points to `dsda-doom`'s options; nor a pad's buttons.
- **Not shown:** Ref has no weapons or items section beyond How to Play (the Inventory shows each weapon's and key's picture), no written walkthrough, and the AI has no curated hints for Doom (`hints.json` is empty): Missions has the level guide the extractor generates from the map (DOOM-13) beside the kill, item and secret ratios.
- **Not shown:** Freedoom names no monster for its secret levels' Wolfenstein and Commander Keen guests: a Freedoom game leaves them out of Ref (the asset list says so) and labels their dots "Monster".
- **Not shown:** Items' "This level" counts (Kills, Items, Secrets) open no list of what's left: tapping one shows nothing more. The map's pins show where the level's items and secrets are (design rule 12, `plugin/live.test.ts`).
- **Not shown:** Doom's and Doom II's levels go by number (`E1M1`, `MAP01`) when their WADs are picked one by one, or sit in a folder without the re-release's `Common.kpf`: the WADs hold no names (DOOM-22). The status strip always gives the number.
- **Not shown:** the Fist has no pickup, so no picture: its slot shows its name. With only Doom's IWAD (no Doom II, Final Doom or Freedoom 2), the Super Shotgun has none either; nor has the Pistol with id's IWADs, which carry no pistol pickup picture (only Freedoom's do). The build says which (DOOM-09).
- **Not shown:** the pictures come from the IWADs only: a PWAD that redraws a pickup doesn't change its picture.
- **Not shown:** the name of a level still ahead, or of one left unfinished, in "Your best on each level", whatever the spoiler level: the pack isn't told which was chosen, and the game keeps no record of a level entered but not finished (DOOM-31).
- **Not shown:** a hurt monster's bar where a map (UDMF) gives that monster its own health: the full amount isn't known, so a boss there has its amount as text.
- **Not shown:** a bar for more than the three bosses nearest you: some levels hold a dozen (`MAX_BOSS_BARS`, `src/things.ts`). The others keep the bar under their dot.
- **Not shown:** the last boss of Doom II has no dot and no bar: the engine doesn't count it as a monster. Nor have lost souls, for the same reason.
- **Not shown:** a boss's bar on the demo page's engine, which doesn't say where its states are: a hurt boss has the bar under its dot alone.
- **Not shown:** Ref's Monsters can't be narrowed to the level you're in: many kinds are on more levels than one entry may be filed under (20), and below Everything the levels a monster is on are held back (DOOM-20). Its card's Where lists them.
- **Can be wrong:** Ref's health, speed, pain chance and drops are the stock engine's (`src/monsters.ts`): a PWAD's DEHACKED patch that changes a monster isn't read.
- **Can be wrong:** with several campaigns built at once (the Steam folder), a monster's levels line names each campaign's levels, and gives a count where they don't fit on one line; an add-on campaign (No Rest for the Living, the Master Levels, Legacy of Rust) carries Doom II's levels too, so they're named or counted again under it.
- **Can be wrong:** started on an IWAD under one of its rarer file names (`doomu.wad`, `doom2f.wad`, `bfgdoom2.wad`), the map shows only if it was built from that file: a build from a folder knows only the names the Steam re-release uses (`DOOM_CAMPAIGNS`, `src/campaigns.ts`).
- **Can be wrong:** a level's best kills, items and secrets are each the most of any run on that skill, as `dsda-doom` keeps them, so a level can read as done at 100% though no single run got everything; finishing it on a harder skill starts them again (below Ultra-Violence).
- **Can be wrong:** the guide's rows read as not done, not as untracked, wherever the live source doesn't stream their flags: on the title and in its attract demos (where the core also offers its own "How do I complete …" chips for them), and for every map but the current one (what the AI is told of earlier maps, and the progress the core keeps). The core reads a missing flag as not set (`completedByFlags`); each flag names its map, so a row is never ticked wrongly (DOOM-15).
- **Can be wrong:** a key's map card shows its objective ("Linked to stage goal: Get the Blue Keycard (opens 2 doors)") in place of its own note, so a key lying inside a secret no longer says so on its card (the AI still gets it): the core's card shows one or the other (`requiresObjective`). A key placed on some skills only keeps its note and has no "On Map".
- **Can be wrong:** the keys' order and what an exit needs come from the route graph, which takes every switch and walk-over line as already used; where no set of the map's keys reaches an exit on it, the row names none (DOOM-13, `routeLevel`, `src/tools/guide.ts`), as on Freedoom 2's MAP01, whose way to the exit room the graph doesn't find. A key counts as reachable from beside its ledge, and an exit switch in a low alcove from beside the alcove (DOOM-19). A lift, or a floor a switch raises or lowers, counts as worked whatever key its trigger sits behind, and a perpetual lift as rising no higher than it rests. A map whose start, keys or exit the graph can't connect lists its keys in the inventory's order.
- **Can be wrong:** Chocolate Doom in WebAssembly (`d7571049…`, the GameSlate demo page's engine build: cloudflare/doom-wasm at 65e0d3ae with the core's patch) is read at the 32-bit offsets of `src/offsets-wasm32.ts`, which `tools/probe-offsets-wasm32.c` printed from the engine's headers; only that build, and the page supplies each global's address. A secret already found before attaching reads as not found (vanilla clears the sector's special). No run on this build has found a secret yet (Freedoom 1's four attract reels find none), so its secret read is unconfirmed.
- **Not supported:** GZDoom, Crispy Doom and Windows builds of `dsda-doom` are not yet probed; only `dsda-doom` 0.30.1 on Linux x64 is read.
- **Not supported:** the closed-source KEX re-release (`doom.exe`) can't be read; GameSlate says so and points to `dsda-doom`.

## Verification

- Chocolate Doom in WebAssembly (`d7571049…`): an attract run on the GameSlate demo page, 2026-12-21, in headless Chromium with no input, the app read as each of Freedoom 1's four reels played. DEMO1 (E1M6): Kills rose with the marine's kills (18 to 84 of 192), Items with the pickups (7 to 18 of 60), the ammo moved, and the Map's item pins turned done as the marine took each item (the Pump-action Shotgun, two Miniguns, health refills, the Red Passcard). DEMO2 (the co-op E2M4): Kills 0 to 40 of 158. DEMO3 (E3M9): Kills 0 to 26 of 160, Items 0 to 9 of 77. DEMO4 (E4M6): Kills 0 to 29 of 319, Items 0 to 5 of 111. No reel found a secret. The core's demo page check holds the kills, items and pins on every Pages build (DEMO-42).
- The live source on the pinned `dsda-doom` itself (`src/engine.test.ts`, run with `DSDA_DOOM_DIR` and `GAMESLATE_FREEDOOM1_WAD` set), started headless on Freedoom 1 with no input: each level's best read back from the stats file the engine loaded, and unchanged as its demo's marine killed (DOOM-24), 2026-12-23; and the campaign of an IWAD the engine found by itself, started with no `-iwad` (DOOM-27), 2026-12-23. A level finished in play hasn't been seen to update it yet.
- Verified live on ChimeraOS (`dsda-doom` 0.30.1), against a synthetic `dsda-doom` memory image (`plugin/live.test.ts`), and via `yarn golden` across every map and picture of Freedoom 0.13.0 (BSD). The pictures' contrast on their slots is measured from Freedoom's; `DOOM_WADS` measures the player's own (`src/tools/icons.test.ts`).
