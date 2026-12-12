# Verify routes

`gameslate-plugin verify verify/<route>.json` runs the game to a known moment and checks what a
local GameSlate daemon reports against the file. The `verify-gameslate-plugin` skill
(`.claude/skills/`) is the how-to; this folder holds what its routes need. Screenshots a run
writes here (`*.png`) are game-derived and git-ignored. There are no routes yet: Doom was checked
live on the gaming PC (`src/README.md`).

| File | What it is | Run with |
|---|---|---|
| `<route>.json` | A route: the game's command (dsda-doom with `-iwad`, and `-playdemo` for a demo run with no input), steps to the moment, then `expect` (phase, location, counters, ranges). Machine paths are `${NAME}`s, never written in: `tools/verify-specs.test.ts` parses every spec with them set and fails when one runs without them, or names a variable `.env.local.example` doesn't list. | `gameslate-plugin verify verify/<route>.json` |

Set the variables in `.env.local` and export them before a run:
`set -a && . ./.env.local && set +a`.
