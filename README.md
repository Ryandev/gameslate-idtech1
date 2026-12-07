# gameslate-idtech1

A [GameSlate](https://www.npmjs.com/package/@gameslate/sdk) plugin for **idTech 1** games: Doom,
Doom II, Final Doom, SIGIL, No Rest for the Living, the Master Levels and Legacy of Rust.

- **Live:** reads the game from [dsda-doom](https://github.com/kraflab/dsda-doom) v0.30.1
  (position, health, armour, keys, weapons, kills/items/secrets, live monsters, collected items)
  at memory offsets verified with a probe compiled against dsda-doom's own headers
  (`src/tools/probe-offsets.c`), pinned by build id.
- **Maps:** builds floorplans, pins (keys, secrets, items, doors, switches), route graphs and
  3D meshes from **your own WADs**. Nothing from the games is in this repository.

Doom's registry entry (difficulties and item names, `plugin/registry/games/doom/`) ships in the
build, and the core serves it at `/registry/games/doom/`.

The plugin only decodes. The GameSlate core attaches to the game, runs this code in its QuickJS
sandbox, validates what it returns and owns the UI.

## Support Matrix

<!-- gameslate:support-table:start -->

| Game | Builds | Map & Layers | Camera | Live on Map | Pins & Wayfind | Inventory & Missions | Ref & AI |
|---|---|---|---|---|---|---|---|
| [Doom (idTech 1)](src/README.md) | `4c82b6ce…` (live) | 3D mesh + 2D · single | pan/zoom, 2D rotate, 3D tilt | player (heading), enemies (dots) | exits, items, POIs, auto-hide, wayfind, notes | items (full)+gear; no missions | chips, wayfind UI |

<!-- gameslate:support-table:end -->

## Layout

```text
plugin/            manifest.json, live.ts (pack + memory source), assets.ts (map extractor)
src/               the Doom pack, decoder, offsets and source; src/tools/ the WAD extractor
                   tests sit beside the code they test (`*.test.ts`): `plugin/live.test.ts` runs
                   the built plugin against a fake dsda-doom (`src/fake-dsda.ts`), and
                   `src/tools/freedoom.golden.test.ts` is the Freedoom golden test
```

## Develop

```bash
yarn install
yarn run check # typecheck, tests, build the plugin into dist/idtech1
yarn check-and-commit -m "type(scope): description" <path>...   # the check, then a commit of only those paths, on exit 0
yarn golden    # downloads Freedoom 0.13.0 (BSD, pinned by sha256) and checks every map output
```

Releases (`vX.Y.Z` tags) attach `idtech1-X.Y.Z.zip`: what the core loads.

## Licence

MIT. Freedoom, used only by the golden test and never committed, is BSD-licensed.
