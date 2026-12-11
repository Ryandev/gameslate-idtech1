# Doom

## The title screen and its attract demos

- **DOOM-01** On the title and while its attract demos play, the player is at the title, not in
  the demo's map: no map, no difficulty and no status strip. _(found in review, 2026-12-07: the
  title showed the demo's map and skill as the player's)_
- **DOOM-02** On the title, nothing the demo marine reads is shown as the player's: health,
  armour, ammo, kills, items, secrets, monsters and position are left out, so the app says "Not
  tracked". _(found in review, 2026-12-06)_
- **DOOM-03** "Where is the exit?" isn't offered on the title, where there is no exit to find.
  _(found in review, 2026-12-07)_

## Building maps from the player's WADs

- **DOOM-04** A map build from WADs picked one by one builds: the files the core hands in beside
  them (its registry manifest, downloads) aren't read as WADs. _(found 2026-12-06 running
  `gameslate extract-assets doom --input freedoom2.wad`)_
- **DOOM-05** Any map builds in the core's sandbox, however many vertices or edges it has: no
  call spreads more arguments than the sandbox takes (65,535). _(found 2026-12-06 when sdk
  0.3.25's build refused spread arguments)_
