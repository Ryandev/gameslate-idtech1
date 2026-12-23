# Third-party notices

Parts of this repository may be derived from other projects' source code. Their licences require
the notices below to go with that code, including in the built plugin: the build copies this file
into it.

Code ported from an MIT, BSD or CC0 project gets a section here (the project, its URL, each
derived file by its path and what it follows, then the licence text in a fenced block), and each
derived file starts with `/*! Derived from <repo> (<licence>, <copyright>) */`.
`plugin/notices.test.ts` fails on a file with that header that isn't named here. GPL code, or code
with no licence, is never ported (`.claude/rules/data-licensing.md`).

No code is derived from another project yet. dsda-doom (GPL) is read, never ported: its headers
check the memory offsets, through `src/tools/probe-offsets.c`, which is not shipped, and its source
is read for facts: line-type numbers and what the engine does with them.

## Freedoom (data in a test golden, and its monster, item and skill level names)

Freedoom 0.13.0, <https://freedoom.github.io/>. The level guide the extractor generates from
Freedoom 1's E1M1, E1M2 and E4M3 and Freedoom 2's MAP01 and MAP26 is kept, readable, in
`src/tools/golden/freedoom-guide.json` (its sector, thing and line numbers, and where each
secret is from the map's pins), and hashes of every Freedoom 2 output in
`src/tools/golden/freedoom2.json`. Both are read only by `src/tools/freedoom.golden.test.ts` and
never ship. The WADs themselves are downloaded by the test, never committed.

The Freedoom names of the monsters, in `src/monsters.ts`, and of the weapons, keys, ammo and every
other pickup, in `src/names.ts`, follow Freedoom's manual and its IWADs' own DEHACKED strings, and
ship in the plugin (Ref's monsters, the Map's dots and pins, the Inventory, the level guide and
the chips). `src/tools/bestiary.freedoom.test.ts` and `src/tools/names.freedoom.test.ts` check
them against the IWADs, which they read from `GAMESLATE_FREEDOOM1_WAD` and `FREEDOOM2_WAD`. Its skill level names, in `src/manual-text.ts` (Ref's How to Play), follow its manual's New Game table.

```text
Copyright © 2001-2024
Contributors to the Freedoom project.  All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

  * Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.
  * Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in the
    documentation and/or other materials provided with the distribution.
  * Neither the name of the Freedoom project nor the names of its
    contributors may be used to endorse or promote products derived from
    this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS “AS
IS” AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED
TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER
OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

For a list of contributors to the Freedoom project, see the file
CREDITS.
```
