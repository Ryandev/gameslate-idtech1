# Doom

## The title screen and its attract demos

- **DOOM-01** On the title, between its attract demos' reels, the player is at the title: no map,
  no difficulty and no status strip. _(found in review, 2026-12-07: the title showed the demo's
  map and skill as the player's)_ While a demo plays a level, DOOM-12 holds instead.
- **DOOM-02** On the title, between its attract demos' reels, nothing the demo marine reads is
  shown: health, armour, ammo, kills, items, secrets, monsters and the position are left out, so
  the app says "Not tracked" (the Ammo card, which shows only the game's own kinds, is left out
  there: DOOM-18). _(found in review, 2026-12-06)_ While a demo plays a level, DOOM-12
  holds instead.
- **DOOM-03** "How do I reach the exit?" (until 0.10.0 "Where is the exit?") isn't offered on the title, where there is no exit to find,
  nor while an attract demo plays a level, whose exit isn't the player's to find. _(found in
  review, 2026-12-07)_
- **DOOM-12** While an attract demo plays a level, the Map shows the demo's level and follows its
  marine: the state carries the demo's map as the location, the marine's position, the level's
  live monsters (as in play: level data, not progress), the demo's own run (its skill, health,
  armour, ammo, weapons, keys, kills, items, secrets and level guide, so Inventory and Missions
  follow it as it plays) and the `attract_demo` flag; the status strip reads "Watching the game's
  demo", and no chat chip is offered. It stays phase `title`, so the core keeps none of it as the
  player's (SHELL-28), and items the demo's marine saw aren't carried into the player's own game
  of that map. _(#86, 2026-12-19: "The companion app doesn't work on the attract demo either.
  That would have been a good selling point for it??")_ The monsters since 0.10.0 _(the
  maintainer, 2026-12-20, watching the demo page: "the cursor/user moves correctly however
  enemies are not displayed")_; the run since 0.10.1 _(the maintainer, 2026-12-20: "under the
  attract freedom, the inventory isnt updating?")_; until then it was left out as "not the
  player's", which the core's title rule now holds.

## Ref: the monsters

- **DOOM-17** Ref has a Monsters section once the player's WADs are built: one entry per kind of
  monster their levels place on a single-player skill, in the cast's order, each named as the
  game being played names it (a Freedoom IWAD's monsters by Freedoom's names, never Doom's), with
  its picture (its front-facing sprite from their WADs, built on their PC), its health, speed and
  pain chance from the engine's table, what it drops, every level it's placed on, then for a skill group that leaves
  some out a line naming only those (its card's Where), and a tip in our own words (its Tip). A kind
  Freedoom names nothing (its secret levels' guests) is left out and the asset list says so. The
  Map's live dots carry the same names, so a dot's card finds its facts. _(#14, the maintainer,
  2026-12-20, on the demo page: "theres no ref tab on the freedoom demo, is that a todo?")_
- **DOOM-20** Ref's Monsters names every monster at every spoiler level: Doom's and Freedoom's
  manuals name them, and the game keeps no record of the monsters met, so a name gives nothing
  away (`namesSafe`, QUEST-14). Below the Everything level, the levels a monster is on wait
  behind a Reveal, as the core holds back an unmet actor's Where (QUEST-13). _(core #143, sdk
  0.22.0: until then the whole list was "Not tracked: 19" below Everything)_
- **DOOM-33** Each live monster on the Map has the health it has left and what it began with, so the
  Map draws a bar under a hurt one (MAP-120): the mobj's own health, and its kind's from the
  engine's table, left out where a map (UDMF) gives the monster more or less. One on the
  player's side has neither. A boss after someone (awake: its state no longer runs what it waits in)
  is marked, so the Map draws its named bar (MAP-121): the Cyberdemon and the Spider Mastermind on
  any level, the Baron of Hell on E1M8 alone, by the names of the game being played; the three
  nearest the player at most, since some levels hold a dozen. One still waiting is a monster like
  the rest. A read that fails gives no sample. _(2026-12-25, for the core's #458)_
- **DOOM-34** Ref's Monsters can be narrowed to the bosses: the kinds the engine names as an episode's
  last fight (dsda-doom's MF2_E1M8BOSS, MF2_E2M8BOSS and MF2_E3M8BOSS, dsda/global.c), the Baron of
  Hell, the Cyberdemon and the Spider Mastermind. _(2026-12-25)_

## Names: Freedoom's or Doom's

- **DOOM-18** Everything the player picks up, holds and fires is named as the game being played
  names it, picked from the IWAD's file name as DOOM-17's monsters are: a Freedoom IWAD's by
  Freedoom's own names (its manual's; its DEHACKED strings say the same where they name the
  thing), never Doom's; id's IWADs by Doom's. That holds for the Inventory's Weapons, Keys and
  Ammo (Freedoom's Handgun, Blue Passcard and Missiles), the Map's item pins (Ectoplasmic Surge,
  Crate of Missiles) and the secrets placed by them, the level guide's key rows, the key chips
  ("Which door needs the Blue Passcard?"), what a Ref monster drops and the asset list's notes,
  and for the skill level the panels and the AI name (Freedoom's Bring On The Pain, never Doom's
  Hurt Me Plenty), each skill its own difficulty id per game with the same rank, so a pin gated on
  a skill holds in either game.
  The state says whose names from its first state, the title's included, so no slot of the other
  game's is ever drawn; the Ammo card shows only the game's own four kinds, so on the title, where
  no ammo is read (DOOM-02), it is left out. A locked door opens to either game's key of its
  colour. _(the maintainer, 2026-12-20, on the demo page: "the Inventory still shows Doom's item
  and weapon names when the game is Freedoom"; the skill level, gameslate-idtech1#17, 2026-12-23)_

## Co-op

- **DOOM-16** In a co-op game, and while an attract demo plays a co-op reel (Freedoom 1's DEMO2,
  DEMO3 and DEMO4 have three marines; Freedoom 2's DEMO2 and DEMO4 two), each other marine in the
  game (`playeringame[]`, but the local one) is a partner in the state (COOP-01): numbered by
  their player slot, counting the local marine as Player 1, so a marine keeps their number; in
  the level's place, with their position and facing from their map object (none while they have
  none). Only in a level: between the reels, on the tally screen and in a finale there are none,
  and alone in the game the state carries none. A reel's partners come with its `title` state, so
  the core keeps nothing of them (COOP-06, SHELL-28). Both sources read them: dsda-doom and the
  demo page's WebAssembly engine. _(#98, the maintainer, 2026-12-20, watching the demo page: "no
  coop player yet?")_

## The level guide

_(#13, the maintainer, 2026-12-20: "we have no guide data, anything we can do about that?")_ All
of it is built by the asset extractor from the player's own WAD, worded by the pack's templates:
no walkthrough text is written or committed.

- **DOOM-13** Missions shows each level's guide as its place's objectives: the keys the map
  places (single-player skills only), in the order its route graph lets the player take them
  (those the exit needs first), each saying how many doors it opens (a door any key, or several
  colours, open counts for each of them); the exit, and
  the secret exit where there is one, each with the keys it needs ("no key needed"; nothing
  said when no set of the map's keys reaches it on the graph): those the walk to it needs, by DOOM-36's
  rule that a way opens only once something the player can get to opens it, so a key whose door hides
  a switch on the way is named, and no row names fewer than its route takes; where that walk doesn't
  get there, the route graph's, which takes every switch as used; and each secret sector as a row,
  numbered and placed as its pin is (DOOM-37). A key's and an exit's pins name
  their objective, so the row's "On Map" finds them. A key placed on some skills only is a row
  on those skills only. A door needs a key (its pin tinted, the route graph's way through it
  locked) only while nothing unlocked opens or moves it too: then any of its locked openers'
  colours opens it, whether a face opened by hand or a switch or line elsewhere.
- **DOOM-14** The Map's cards answer the guide's questions without the AI: a key's pin links
  each door it opens ("Opens") and each door links back ("Opened with"), and the exit's pin
  names its objective, with the keys it needs. Chat offers "Where is the blue key?" (and yellow,
  red) while a key of that colour that the map placed still lies in the level and the player
  holds neither of its keys, never on the title or in an attract demo; "Which door needs the
  Blue Keycard?" while it's held; and "How do I reach the exit?" (DOOM-03).
- **DOOM-15** The guide's rows tick from flags the live source streams, each naming its map
  (`doom.e1m3.key_done.blue_keycard`, `.secret_found.<sector>`, `.finished`), since the core judges
  every map's objectives against the state it has now: holding the blue key on one map ticks no
  other map's row. A key row ticks while the key is held, and stays ticked on the tally screen
  or the episode's ending, where the game has taken the keys; a secret row ticks once the secret
  is found; the exit row on the tally screen or the episode's ending. None of these flags is streamed on
  the title or in an attract demo.
- **DOOM-19** The route graph the guide's order and the exit's keys come from (the Map's
  wayfinding routes over it too) finds the ways the game opens: a lift goes down as far as the lowest floor beside it, so a lift resting shut
  against its ceiling, or one whose way off is open only lowered, is a way on and off (each
  perpetual lift too); every switch that raises or lowers a floor (the donut among them) moves its
  sector out of the way, as the other floor switches do; a key is picked up from beside its
  ledge or rail as well as from its own sector, when its box overlaps the line between and it lies
  no higher above that floor than the player is tall, nor more than 8 below it; and an exit
  switch in an alcove too low to stand in is pressed from beside the alcove, across a line of
  the alcove that is open and within use range (64) of the switch. _(found 2026-12-20
  building on #13: the guide named no keys for 27 of Freedoom's 68 levels' exits, the start of
  Freedoom 2's MAP15 and MAP26 reached 11 and 5 sectors)_

- **DOOM-36** Each level has a route to its exit, for each skill: the keys to take, the locked doors to
  open and the switches to press that the exit can't be reached without, in an order the map
  allows, then the exit, each with its pin and with what the game says once it's done. Unlike the
  route graph (DOOM-19), a way opens only once something the player can get to opens it. What is
  next is the first step not done, whatever order the others were done in, a key already held
  included, and at every point it is within reach with what the player holds. None is given where
  the level has no exit or start, where the map's lines don't tell how the exit is reached (a gap to
  run across, a floor that a boss's death lowers), or while the game doesn't say whether the step is
  done. Nothing shows it yet: the Map's and Missions' Next is a written walkthrough's, so this waits
  for a core that takes a level's own. _(the lead's brief, 2026-12-26)_
- **DOOM-37** Every secret's row in Missions has "On Map": on every level its pin names the row's
  objective. The row reads "Secret 2 of 4", which its pin is then called on the Map, so that a core
  that draws an objective's number (core MAP-512) puts the same 2 on both, with the
  place on the line under it ("About 8 m south-west of the Stimpack"): the place may name an item
  the player hasn't found, which a pin's name must not. Its card says which secret and where, and
  not how it opens. _(the lead's brief, 2026-12-26; "Find secret 2 of 4" until the maintainer asked
  on 2026-12-27 for a mark that matches the Map's)_
- **DOOM-38** A tap says something: a weapon or key in Items opens one or two sentences on what it
  does, in our own words and its own game's names, naming no other item, and while the player lacks
  it a button to one of its pins, where the level places it on their skill. That pin is one there
  on as many skills as any, and outside a secret where there is a choice. On the Map the card of every weapon,
  key, power-up, health and armour pickup says what it does. _(the lead's brief, 2026-12-26)_

## The player's best on each level

- **DOOM-24** Missions' Main Quests tab (Side Quests until sdk 0.31.0) lists every level of the campaign under "Your best on each
  level", with the most kills, items and secrets the player has finished it with, on the hardest
  skill they finished it on: `now` for the level being played, whatever its best, else `done` at
  100%, `missed` with something left, `later` when not finished yet. dsda-doom keeps these itself (its `stats.txt`), so
  levels finished before GameSlate was installed count, and a demo's run never does; the list holds
  on the title and while a demo plays. A kill count the engine doesn't keep (Nightmare's) is left
  out, never shown as 0. The heading counts what the rows say: levels finished, and how many are
  short of 100% (the rows that read `missed`, and the level being played if it is). A finish with a count the engine didn't keep reads
  `done`, since nothing is known to be left, and the heading says apart how many are "not fully
  counted by the game", so neither calls it 100%. The AI is told the same line. An
  engine that keeps no such table (the demo page's) shows no list. _(#2)_

- **DOOM-31** That list calls a level the player has reached by its name, as the Map does
  ("E1M1: Its Name"), from their own files (DOOM-22): one they have finished, and the one they are
  playing, its tally screen included. A level still ahead, a secret one too, goes by its number
  alone, at every spoiler level: the core doesn't hold back what a list draws (MISSIONS-32), nor
  tell the pack the level chosen. The game keeps no record of a level left unfinished, so that one
  goes by its number again once it's left. A demo's level is not one reached. Before a build, and for
  a level its files don't name, the number stands alone. No name is committed. _(core #272)_

## The Map's pins

- **DOOM-21** A picked-up item's Map pin, once the item has left the level, reads "Collected"
  (its tooltip, "Pump-action Shotgun (Collected)", and its card's pill): every pickup category
  (keys, weapons, power-ups, health, armour, ammo boxes, single ammo, bonuses) names it, never the
  core's "Opened", which reads as a chest. A found secret's pin reads
  "Found" (core #198, sdk 0.27.0).
  _(core #167, seen on the demo page 2026-12-21, Freedoom 1's attract reel: "Pump-action Shotgun
  (Opened)")_

- **DOOM-25** The pin of a switch (or a wall that is shot) that works once reads "Activated" once it
  has been used, and is unticked again when the level starts again or a save from before is loaded.
  One used before GameSlate first saw the level is ticked too: the engine keeps what each line was
  loaded as, but for a line sharing its side with a later line of another kind (a packed WAD), which
  then says nothing. While a level loads, no switch is said to be used or not. A switch that works
  again and again has no tick. With spoilers at "Only what I've found", a one-time switch is drawn
  once used, as an item is. Read from dsda-doom only: the demo page's engine doesn't give them yet.
  _(#3)_

- **DOOM-32** A door the player has opened reads "Opened" on its pin, and stays a place to go: it
  keeps its route and its line in what the AI is told (the core's MAP-62 to 64), since a door is gone
  through again. What counts, decided from the engine's own source:
  - **A door that shuts again by itself** stays ticked: "Opened" says it has been opened, not that
    it's open now. The engine counts every line a player presses or walks over, in its saves too, so
    this holds for a door opened before GameSlate saw the level.
  - **A locked door** ticks when it opens, never at a press without its key. The engine counts both
    alike, so one that opens again and again and was opened before GameSlate saw the level has no
    tick until it's next seen open; one that opens once only is always known.
  - **A door opened from elsewhere**, by a switch, a line walked over or a wall that is shot, ticks
    as the door, not only its switch. Pressing a line that is to be walked over, or a switch from
    behind, does nothing and is counted the same, so for those that work again and again the door
    must be seen open too, as a locked one; so must one opened by a wall shot again and again, since
    shots aren't counted. (A line that works once, pressed by the player and then set off by a
    monster, counts as the player's.)
  - **A door that opens from one side only** ticks like any other: it says nothing of the way back.
  - **A door already open** when GameSlate first sees the level is ticked if it stands open with
    nothing moving it (the player fits under it), whoever opened it. One the level starts with open is
    never ticked: nobody opened it.
  - **A door a monster opens** for a while isn't ticked by that. It is once the player walks through
    it or presses it: the engine counts either as it does opening it, and the player has used the door.
  - Another marine of a co-op game, or a demo's marine, counts as the player.
  The ticks go by the save when one is loaded, and are gone when the level starts again. While a level
  loads, no door is said to be opened or not. Below the Everything spoiler level a door is drawn as
  before, opened or not. Read from dsda-doom only: the demo page's engine doesn't give them yet. _(#3)_

## Building maps from the player's WADs

- **DOOM-04** A map build from WADs picked one by one builds: the files the core hands in beside
  them (its registry manifest, downloads) aren't read as WADs. _(found 2026-12-06 running
  `gameslate extract-assets doom --input freedoom2.wad`)_
- **DOOM-05** Any map builds in the core's sandbox, however many vertices or edges it has: no
  call spreads more arguments than the sandbox takes (65,535). _(found 2026-12-06 when sdk
  0.3.25's build refused spread arguments)_
- **DOOM-11** Every asset builds from the Steam re-release's folder, whose .kpf archives, DLLs and
  logs sit beside its WADs: only a file whose header says WAD is ever read as one, and an asset
  builds the same in a builder that never listed the folder. A picked file that isn't a WAD is
  named in the list's notes and left out. _(found 2026-12-16: on the PC every asset of 0.8.4
  failed with "Common.kpf: not a WAD")_
- **DOOM-40** Freedoom's maps build from a folder: `freedoom1.wad` and `freedoom2.wad` are known
  campaigns as id's are, with Freedoom's names, and the folder the game runs from, whatever the player
  calls it, is offered when it holds a WAD (DOOM-42). A `Common.kpf` beside them names their levels. A build from such a folder drops no maps built from Steam's. Where one
  folder holds both games' WADs, Ref's monsters and the pictures are id's alone, never a mix. _(#20,
  2026-12-29: with the game running from its own folder, the page found no game files, and
  `--input-dir` said "no known Doom campaign in these files")_
- **DOOM-42** The plugin asks for every `.wad` file and `Common.kpf`, in place of eleven WADs by name, and for
  nothing else. The plugin's code opens only the WADs of the campaigns it knows, so another's (a mod's, the
  port's own `dsda-doom.wad`) is not opened by it, listed or built; GameSlate itself checks each file for
  changes. The price, against DOOM-40 as it was: a folder
  the game runs from with only such a WAD in it is offered too, and its build says "no known Doom campaign
  in these files". _(the maintainer, 2026-12-29: "maybe it would also be easier if the plugin just asked for
  all .wad files instead of doom.wad explicitly")_

- **DOOM-22** A level goes by its name wherever the player's own files give one: its WAD's lumps
  (UMAPINFO, DEHACKED), else, in the Steam re-release's folder, the level list of the re-release's
  own menu (`Common.kpf`), which names Doom's and Doom II's, whose WADs don't. A menu that can't be
  read costs only the names, and the asset list says why. An add-on's level with no name of its
  own never takes the name of the level it replaces; a WAD of
  names alone names them wherever it is in the list. No list of names is committed. _(#1; found 2026-12-23 on the PC: TNT,
  Plutonia and the add-ons name theirs, Doom and Doom II showed `E1M1` and `MAP01`)_
- **DOOM-23** The level being played is built first: each level's asset names its place, so the core
  draws its Map before the rest of the campaigns are built (the core's MAP-51). _(#15)_

- **DOOM-27** The campaign (which levels the Map and Missions show) and the names (Doom's or
  Freedoom's) are those of the WADs dsda-doom has loaded, read from its own list, however it was
  started: told its IWAD, given a WAD to open, or finding an IWAD by itself. Its own WAD, its
  autoload folders' and DEHACKED patches don't count. Until it has its IWAD, nothing is said of a
  game. _(the README's gap: with no `-iwad`, TNT and Plutonia showed Doom II's levels, and
  Freedoom took Doom's names; the lead's brief, 2026-12-23)_

## The Map's ground, shaded by height

- **DOOM-28** Every level hands the app its floors, each sector's at its one height, and its walls,
  each from its room's floor to its ceiling, so the Map's Outline view shades the ground by its
  height relative to the player (the core's MAP-65 to MAP-92): the player's own height is a mid
  grey, higher ground lighter, lower darker. Steps, doors in their key's colour, exits and secret
  floors are drawn over it as before. A floor is covered once and its holes not at all, in the 3D
  view too. A level past the app's limits (100,000 triangles or walls), and a device that can't
  shade, keep the flat map. _(the maintainer's pick of look, core #291, 2026-12-23)_
- **DOOM-29** A floor that moves is shaded at the height the level starts with. A shut door or
  pillar (its ceiling down on its floor) sunk below everything beside it is shaded at the lowest
  open floor beside it, never as a pit. _(the lead's brief, 2026-12-23)_
- **DOOM-30** The shaded map draws no line the flat one doesn't, and gives no hidden door away:
  a line that the game's automap draws as a plain wall to hide a secret looks like every other
  wall, whether the player is near its height or far from it, and a room the automap never draws
  stays out. Two floors at different heights do show as two greys, also where the automap leaves
  out the line between them.
- **DOOM-35** The Map's Drawn view, flat or tilted, gives away nothing the Outline doesn't. A sector
  the Outline leaves out has no floor and no walls in it. A secret's floor is the Outline's purple,
  its walls too, never their own textures. A shut door hidden behind a line that poses as a wall, or
  that the automap leaves out, has the floor of the largest open room beside it, and a line that
  poses as a wall stands as one, looking as the real wall it joins does. Ground the player comes to
  only through a secret is the Outline's plain floor colour. Where the automap leaves out the line
  between two floors at one height, both look as the larger does; at two heights only the step
  between them stands. Floors whose textures differ where the automap has no line to hide are drawn
  as the game lays them. _(found 2026-12-25: the view the Map opens on drew closets, secrets and a
  secret's teleporter in their own textures; the lead's brief)_

## The game it reads

- **DOOM-39** dsda-doom's own Linux downloads are read: the 0.30.1 and 0.30.2 AppImages on the
  project's releases page, as our own 0.30.1 build is, and each is named to the player as a version
  that works when another is found. Any other build is refused. _(#20, 2026-12-29: a newcomer's run
  found that only a build of ours was read, while the README said "dsda-doom v0.30.1")_

- **DOOM-41** Reading a level costs few calls out of the sandbox, however many objects it has: the
  first sample one for each page of memory they lie on, those after it one for them all. What is
  said of them is the same as when each was read by itself; a page that can't be read, and a list
  caught mid-change, drop the sample. _(#21, 2026-12-29: at two calls an object a sample outlasted
  the engine's step and was made three times over, and while maps were built the core stopped the
  live view for running over its time)_

## What the AI and the status strip are told

- **DOOM-06** The AI is never told an armour figure the game didn't give: with health read and
  armour not, its facts give the health alone, never "0% armor". _(design audit, 2026-12-16:
  `armor ?? 0` told it "100% health, 0% armor")_
- **DOOM-07** The status strip leaves out a ratio it didn't read, rather than a typed "?" (the
  strip can't draw the unknown mark), and spells out Kills, Items and Secrets where it has room,
  abbreviating them to K, I and S only on a narrow strip. _(design audit, 2026-12-16, design rule
  4)_

## The inventory's pictures

- **DOOM-08** Every weapon, key and the Backpack shows its pickup's own picture, and the Ammo
  cards theirs (clip, shells, rocket, cell), built from the player's IWAD on their PC; only the
  Fist, which has no pickup, keeps its name. _(design audit, 2026-12-16, design rules 1 and 5:
  every slot was a word)_ The pictures build in the format of the game's other images (PNG, as
  the textures are), since the core takes one per game and keeps it across runs. _(#9,
  2026-12-18: the pictures were WebP, and the PC's build failed on the chainsaw)_
- **DOOM-09** The Super Shotgun's picture, which only Doom II's IWADs carry, is left out (its slot
  keeps its name) when the player's IWADs are Doom's alone; so is the Pistol's, which only
  Freedoom's IWADs carry (id's have no pistol pickup picture); the asset list says which. Any other
  picture missing from an IWAD stops the build, naming it. _(design audit, 2026-12-16; the Pistol
  found 2026-12-17: on the PC the pictures failed "no IWAD in these files has the sprite PISTA0")_
- **DOOM-10** The pictures stand at 3:1 or better off their slots. _(design audit, 2026-12-16;
  the build skill's §5)_
