---
gameId: doom
title: Doom (idTech 1)
builds:
  - id: 4c82b6ce72a4173179c49c6b13538376fe92e3e4
    label: dsda-doom 0.30.1 (Linux x64)
    verification: live_played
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
    icons: glyphs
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
- **Asset Extraction (`gameslate extract-assets doom`)**: Parses the player's own IWADs/PWADs (`DOOM.WAD`, `DOOM2.WAD`, `TNT.WAD`, `PLUTONIA.WAD`, `SIGIL`, `NRFTL`, Master Levels, Legacy of Rust, Freedoom) in the QuickJS asset sandbox to generate vector floorplans, `GS3D` 3D sector meshes + texture atlases, `NavGraph` wayfinding graphs, and categorized thing/linedef pins.

## Map

- **Geometry & Camera**: WAD sector floorplans and textured 3D sector meshes (`3d_mesh`) with pan/zoom, two-finger 2D rotation, and two-finger 3D tilt (`northIsPositiveZ: true`).
- **Live Entities**: Doomguy's live `(x, y, z)` and heading, plus live awake/alive monsters as `enemies` markers.
- **Pins & Wayfinding**: Categorized pins (Secrets, Locked Doors, Switches, Keys, Weapons, Power-ups, Health, Armor, Ammo), automatic hiding of picked-up items and discovered secret sectors (`secrets` bitset), custom map notes, and full `NavGraph` wayfinding routes.

## Vitals, Inventory, Missions & Reference

- **Vitals & Status Strip**: Automap status strip (`K kills/total · I items/total · S secrets/total` + level clock), health %, armor %, and active skill level (`I'm Too Young to Die` … `Nightmare!`).
- **Inventory**: 3×3 Weapons grid (with active weapon `equipped`), 3×2 Keycards & Skull Keys grid, Ammo counters (`bullets`, `shells`, `rockets`, `cells` vs max), Backpack, and level ratios.
- **AI**: Live level/health/secret facts, dynamic key-door & remaining-secrets chips, and wayfind routing.

## Known Gaps

- GZDoom / Chocolate Doom / Crispy Doom and Windows builds of `dsda-doom` are not yet probed (only `dsda-doom` 0.30.1 Linux x64).

## Verification

- Verified live on ChimeraOS (`dsda-doom` 0.30.1), against a synthetic `dsda-doom` memory image (`plugin/live.test.ts`), and via `yarn golden` across every map of Freedoom 0.13.0.
