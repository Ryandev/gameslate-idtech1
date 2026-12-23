# Acceptance criteria

What GameSlate promises for the idTech 1 games (Doom, Freedoom), as criteria with ids, each held by
a test that names it (`it('DOOM-01: …')`, or the id in a comment beside the check).
`plugin/spec-trace.test.ts` (the core's, unchanged) fails on a criterion no test names, an id no
file defines, or one defined twice. The app's shared behaviour is the core's
(`gameslate/docs/specs/`); only what's particular to these games is here.

- A request or report becomes a criterion first, then a failing test, then the fix.
- One checkable promise per criterion, in plain words, with who asked or what found it, and when.

| File | Covers |
|---|---|
| `doom.md` | The title screen, building maps from the player's WADs, what the AI and the status strip are told, and the inventory's pictures |
| `manual.md` | Ref read like the game's manual |
