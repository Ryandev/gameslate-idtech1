import { describe, expect, it } from 'vitest';
import { CHOCOLATE_DOOM_WASM32 as O } from './offsets-wasm32.js';

/* What can be checked without the engine: the table agrees with itself. The numbers' source is
 * tools/probe-offsets-wasm32.c (see the table's header); this keeps a hand edit from breaking the
 * shape the probe printed. */
describe('the wasm32 Chocolate Doom layout', () => {
    it('fields sit inside their structs, 4-byte aligned, in the probe order', () => {
        const player = Object.entries(O.player).filter(([k]) => k !== 'sizeof');
        for (const [, off] of player) {
            expect(off % 4).toBe(0);
            expect(off).toBeLessThan(O.player.sizeof);
        }
        expect(O.player.cards + 4 * O.counts.cards).toBeLessThanOrEqual(O.player.backpack + 4);
        expect(O.player.ammo + 4 * O.counts.ammo).toBe(O.player.maxammo);
        expect(O.player.weaponowned + 4 * O.counts.weapons).toBe(O.player.ammo);
        expect(O.mobj.x).toBe(O.thinker.sizeof);
        expect(O.mobj.spawnpoint + 4 * 2 + 2 * 3).toBeLessThanOrEqual(O.mobj.sizeof);
        expect(O.sector.special).toBeLessThan(O.sector.sizeof);
    });
});
