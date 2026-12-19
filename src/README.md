---
gameId: doom
title: Doom (idTech 1)
builds:
  - id: 4c82b6ce72a4173179c49c6b13538376fe92e3e4
    label: dsda-doom 0.30.1 (Linux x64)
    verification: live_played
  - id: d7571049a9455d37f275caf452832f9fee9fc7d7802128c2beffe7d9011eb2ce
    label: Chocolate Doom (WebAssembly, the demo page's engine)
    verification: unit_only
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
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: true
    objectives: false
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
    main: false
    side: false
    collectibles: false
  reference: []
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: true
---

# Doom (idTech 1)

## Builds & Asset Extraction

- **Supported Build (`4c82b6ce…`)**: `dsda-doom` v0.30.1 on Linux x64, read at offsets verified by `src/tools/probe-offsets.c` against dsda-doom's headers. Closed-source KEX re-releases (`doom.exe`) report a clear unsupported-executable message pointing to `dsda-doom`.
- **Asset Extraction (`gameslate extract-assets doom`)**: Parses the player's own IWADs/PWADs (`DOOM.WAD`, `DOOM2.WAD`, `TNT.WAD`, `PLUTONIA.WAD`, `SIGIL`, `NRFTL`, Master Levels, Legacy of Rust, Freedoom) in the QuickJS asset sandbox to generate the inventory's pictures (each pickup's sprite from the IWADs), vector floorplans, `GS3D` 3D sector meshes + texture atlases, `NavGraph` wayfinding graphs, and categorized thing/linedef pins.

## Map

- **Geometry & Camera**: WAD sector floorplans and textured 3D sector meshes (`3d_mesh`) with pan/zoom, two-finger 2D rotation, and two-finger 3D tilt (`northIsPositiveZ: true`).
- **Live Entities**: Doomguy's live `(x, y, z)` and heading, plus live awake/alive monsters as `enemies` markers.
- **Attract demos**: while the title screen's attract demo plays a level, the Map shows that level and follows the demo's marine, and the status strip reads "Watching the game's demo". The plugin sends nothing else the demo reads (the `attract_demo` flag, `attractDemoState` in `src/decode.ts`, DOOM-12); what the core does with the demo's level is under Limitations.
- **Pins & Wayfinding**: Categorized pins (Secrets, Locked Doors, Switches, Keys, Weapons, Power-ups, Health, Armor, Ammo), automatic hiding of picked-up items and discovered secret sectors (`secrets` bitset), custom map notes, and full `NavGraph` wayfinding routes.

## Vitals, Inventory, Missions & Reference

- **Vitals & Status Strip**: Automap status strip (`Kills 3/24 · Items 1/5 · Secrets 0/2` + level clock; `K`, `I`, `S` on a narrow strip, and a ratio not read left out), health %, armor %, and active skill level (`I'm Too Young to Die` … `Nightmare!`).
- **Inventory**: 3×3 Weapons grid (with active weapon `equipped`), 3×2 Keycards & Skull Keys grid, Ammo counters (`bullets`, `shells`, `rockets`, `cells` vs max), Backpack, and level ratios. Every weapon, key, the Backpack and each Ammo card shows its pickup's own picture, built from the player's IWAD (`src/icons.ts`, `src/tools/icons.ts`) on light stone slots so it reads (DOOM-08, DOOM-10).
- **AI**: Live level/health/armour/secret facts (each only when read), dynamic key-door & remaining-secrets chips, and wayfind routing.

## Limitations

- **Not tracked:** an item picked up before GameSlate attached to the level shows as not tracked, not collected: the live source marks an item pin collected only once it has seen that item in the level and then seen it gone (`itemFlags`, `src/things.ts`).
- **Not tracked:** on the title screen and while its attract demos play (or a demo started with `-playdemo`), the inventory, the held weapon, the vitals, ammo and level ratios, the difficulty, the item and secret flags and the monsters read "Not tracked": the player struct and the level there are the demo's, not the player's (`runFields`, `src/decode.ts`). Between the demos' reels the location is `title`, with no map and no position (`TITLE_LOCATION_ID`, `src/campaigns.ts`).
- **Not tracked:** door and switch pins never show as opened or pressed: they carry no `collectedBy` (`src/tools/mechanisms.ts`).
- **Not shown:** items dropped during play (a zombie's clip, a shotgun guy's shotgun) have no pins: pins come from the map's placed THINGS only.
- **Not shown:** multiplayer-only items, and items placed on no single-player skill, have no pins (`skillGate`, `src/tools/pins.ts`).
- **Not shown:** the map doesn't name the room or sector the player is in, and shows no other players in co-op or deathmatch (front matter: `roomOrFloor: false`, `rivalsOrPlayers: none`).
- **Not shown:** there are no missions, reference pages or timelines, and the AI has no curated hints for Doom (`hints.json` is empty); the level's kill, item and secret ratios stand in for progress.
- **Not shown:** Items' "This level" counts (Kills, Items, Secrets) open no list of what's left: tapping one shows nothing more. The map's pins show where the level's items and secrets are (design rule 12, `plugin/live.test.ts`).
- **Not shown:** the Fist has no pickup, so no picture: its slot shows its name. With only Doom's IWAD (no Doom II, Final Doom or Freedoom 2), the Super Shotgun has none either; nor has the Pistol with id's IWADs, which carry no pistol pickup picture (only Freedoom's do). The build says which (DOOM-09).
- **Not shown:** the pictures come from the IWADs only: a PWAD that redraws a pickup doesn't change its picture.
- **Can be wrong:** the core takes an attract demo's level as a place the player has been, from the location alone, and the plugin can't stop it: the daemon logs "entered" for the demo's level, so every device, including one that connects later, marks it visited (with spoilers held back, its name and pins then show as a played level's would); the AI is told the player recently entered it until another game starts; and if the game closes during a demo, "Last played" names the demo's level.
- **Can be wrong:** when dsda-doom picks its IWAD by itself (no `-iwad` on the command line) and that IWAD is TNT or Plutonia, the map shows Doom II's level of the same number: without the file name the game mode only tells Doom II-style from Doom-style (`campaignOrDefault`, `src/decode.ts`).
- **Can be wrong:** Chocolate Doom in WebAssembly (`d7571049…`, the GameSlate demo page's engine build: cloudflare/doom-wasm at 65e0d3ae with the core's patch) is read at the 32-bit offsets of `src/offsets-wasm32.ts`, which `tools/probe-offsets-wasm32.c` printed from the engine's headers; only that build, and the page supplies each global's address. A secret already found before attaching reads as not found (vanilla clears the sector's special).
- **Not supported:** GZDoom, Crispy Doom and Windows builds of `dsda-doom` are not yet probed; only `dsda-doom` 0.30.1 on Linux x64 is read.
- **Not supported:** the closed-source KEX re-release (`doom.exe`) can't be read; GameSlate says so and points to `dsda-doom`.

## Verification

- Verified live on ChimeraOS (`dsda-doom` 0.30.1), against a synthetic `dsda-doom` memory image (`plugin/live.test.ts`), and via `yarn golden` across every map and picture of Freedoom 0.13.0 (BSD). The pictures' contrast on their slots is measured from Freedoom's; `DOOM_WADS` measures the player's own (`src/tools/icons.test.ts`).
