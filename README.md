# gameslate-idtech1

A [GameSlate](https://www.npmjs.com/package/@gameslate/sdk) plugin for **idTech 1** games: Doom,
Doom II, Final Doom, SIGIL, No Rest for the Living, the Master Levels and Legacy of Rust.

- **Live:** reads the game from [dsda-doom](https://github.com/dsda-org/dsda-doom) on Linux: the
  project's own downloads `dsda-doom-0.30.1-linux-x86_64.appimage` and
  `dsda-doom-0.30.2-linux-x86_64.appimage`, and one 0.30.1 build of ours. No other build works: not
  another version, a distribution's package (Ubuntu's, the AUR's), one you compile, Windows or
  macOS. It reads the position, health, armour, keys, weapons, kills/items/secrets, live monsters
  and collected items, at memory offsets verified with a probe compiled against dsda-doom's own headers
  (`src/tools/probe-offsets.c`; for the downloads, `src/tools/build-official-dsda-doom.sh`), pinned
  by build id.
- **Maps and pictures:** builds floorplans, pins (keys, secrets, items, doors, switches), route
  graphs, 3D meshes and the inventory's pictures from **your own WADs**: Steam's DOOM + DOOM II, or a
  folder such as `~/Games/Doom` with the WADs (Freedoom's, or id's) beside dsda-doom, which the page
  asks about once the game runs from it. From a terminal, name that folder:
  `gameslate extract-assets doom --input-dir ~/Games/Doom`. Without one, the first of the plugin's
  listed folders that exists is used. Nothing from the games
  is in this repository.

Doom's registry entry (difficulties and item names, `plugin/registry/games/doom/`) ships in the
build, and the core serves it at `/registry/games/doom/`.

The plugin only decodes. The GameSlate core attaches to the game, runs this code in its QuickJS
sandbox, validates what it returns and owns the UI.

## Support Matrix

<!-- gameslate:support-table:start -->

| Game | Builds | Map & Layers | Camera | Live on Map | Pins & Wayfind | Inventory & Missions | Ref & AI |
|---|---|---|---|---|---|---|---|
| [Doom (idTech 1)](src/README.md) | `dcd412d2…` (attract), `7cfc07a4…` (attract), `4c82b6ce…` (live), `d7571049…` (attract) | 3D mesh + 2D · single | pan/zoom, 2D rotate, 3D tilt | player (heading), enemies (dots), rivals/players | exits, items, objectives, POIs, auto-hide, wayfind, notes | items (full)+gear+game icons; missions (main) | ref (3), timeline, chips, wayfind UI |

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
yarn install   # also points git at .githooks: a commit runs the check
yarn run check # typecheck, lint caps, tests, build into dist/idtech1, validate, support
yarn check-and-commit -m "type(scope): description" <path>...   # the check, then a commit of only those paths, on exit 0
yarn golden    # downloads Freedoom 0.13.0 (BSD, pinned by sha256) and checks every map output and every name (DOOM-18)
```

The pack's look comes from four seed colours (`themeFromSeeds` in `@gameslate/sdk`, `src/pack.ts`);
`plugin/theme.test.ts` holds its text to 4.5:1, its base dark and its accent out of the done green.
Code ported from another project is named in `THIRD_PARTY_NOTICES.md` (none yet).

## Tests against your own files

Tests that need your WADs run only when their variable is set, and the normal check skips them.
`.env.local.example` lists every variable the repo reads: copy it to `.env.local` (git-ignored)
and fill in your paths. `verify/README.md` describes the verify routes (none yet).

## Release

Bump the version in `package.json` and `plugin/manifest.json`, then push a `vX.Y.Z` tag. The
release workflow runs the whole check and the Freedoom golden test (as `.githooks/pre-push` does
before a push), then uploads
`idtech1-X.Y.Z.zip`, its `.sha256` and `manifest.json`. Players add the plugin in GameSlate's
settings (the cog, "Add plugin") with
`https://github.com/<owner>/gameslate-idtech1/releases/latest/download/manifest.json`, and
GameSlate checks that URL for updates.

## Licence

Copyright (C) 2026 Ryan Powell. This plugin is free software under the GNU General Public License,
version 3 or later (`LICENSE`), and comes with no warranty, to the extent the law allows. Releases up
to 0.10.21 stay under the MIT licence they came with. GameSlate itself is under the same licence, with
an added permission that lets a plugin carry any licence
([PLUGIN-EXCEPTION.md](https://github.com/Ryandev/gameslate/blob/main/PLUGIN-EXCEPTION.md)). Other
people's work keeps its own licence (`THIRD_PARTY_NOTICES.md`).

Freedoom (BSD) is used by the golden tests and the pictures' contrast test; its WADs are
never committed, and `src/tools/golden/freedoom-guide.json` holds the level guide generated
from five of its maps (`THIRD_PARTY_NOTICES.md`).

## Disclaimer

GameSlate is an unofficial, free, open source project. It is not made, endorsed or sponsored by, or
affiliated with, any game's publisher or developer, or any console maker. Game and console names
are trademarks of their owners and are used only to say what GameSlate works with. This repository
contains no games, ROMs, or artwork or audio copied from them: maps and pictures are built on your
own PC from your own copy of the game.

If you hold rights in something you think this repository contains, please
[open an issue](https://github.com/Ryandev/gameslate-idtech1/issues/new) saying what and where, and
it will be looked at promptly.
