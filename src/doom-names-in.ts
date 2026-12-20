/*
 * For DOOM-18's tests (names.test.ts, names.freedoom.test.ts): which of Doom's names a label or
 * sentence uses, so a Freedoom game's can be checked for none. Not shipped: only tests import it.
 */
import { MONSTERS } from './monsters.js';
import { AMMO_NAMES, KEY_NAMES, PICKUP_NAMES, WEAPON_NAMES, type Named } from './names.js';

/* every name either game gives a thing the player picks up, holds or fires */
export const ALL_NAMED: readonly Named[] = [
    ...PICKUP_NAMES.values(),
    ...Object.values(KEY_NAMES),
    ...Object.values(WEAPON_NAMES),
    ...Object.values(AMMO_NAMES),
];
export const FREEDOOM_NAMES = new Set(ALL_NAMED.map(n => n.freedoom));

/* the monsters' names too (monsters.ts): Freedoom's "Shotgun Zombie" holds Doom's "Shotgun" */
const FREEDOOM_WORDS = new Set([
    ...FREEDOOM_NAMES,
    ...MONSTERS.flatMap(m => (m.names.freedoom ? [m.names.freedoom] : [])),
]);
/** Doom's names, of things and monsters, that Freedoom doesn't share. */
export const DOOM_ONLY = [
    ...new Set([...ALL_NAMED.map(n => n.doom), ...MONSTERS.map(m => m.names.doom)]),
].filter(n => !FREEDOOM_WORDS.has(n));

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* a name as a whole word, in any case (a note writes "the super shotgun"); the lookarounds keep
 * the word's own span */
const asWord = (name: string) =>
    new RegExp(`(?<![\\p{L}\\d-])${escaped(name)}(?![\\p{L}\\d-])`, 'giu');

const spansOf = (name: string, text: string): [number, number][] =>
    [...text.matchAll(asWord(name))].map(m => [m.index, m.index + m[0].length]);

/** Doom's names that `text` uses, in any case, as whole words, but for a match that lies inside
 * one of Freedoom's ("Pump-action Shotgun" holds Doom's "Shotgun"; "Box of Shells" still counts,
 * though it holds Freedoom's "Shells"). */
export function doomNamesIn(text: string): string[] {
    const freedoom = [...FREEDOOM_WORDS].flatMap(name => spansOf(name, text));
    const inside = ([from, to]: [number, number]) =>
        freedoom.some(([a, b]) => a <= from && to <= b && b - a > to - from);
    return DOOM_ONLY.filter(name => spansOf(name, text).some(span => !inside(span)));
}
