/*
 * Which key a door sector needs, one rule for the door pins (mechanisms.ts: their tint, the level
 * guide's door counts) and the route graph (nav.ts): the colours of its locked openers (a locked
 * face opened by hand, a locked switch or line elsewhere), but only while nothing unlocked also
 * opens or moves it (a plain door face, or any unlocked trigger tagging it). DOOM-13.
 */
import { NO_SIDE, type Level } from './level.js';
import { lineRole, lineTrigger, type KeyColour } from './specials.js';

const keyOf = (special: number): KeyColour | undefined => {
    const role = lineRole(special);
    return role.role === 'keyDoor' ? role.key : undefined;
};

/** Each sector a door face or a trigger opens or moves, and the lines that do, in the level's order. */
export function sectorOpeners(level: Level): Map<number, number[]> {
    const openers = new Map<number, number[]>();
    const add = (sector: number, line: number) =>
        openers.set(sector, [...(openers.get(sector) ?? []), line]);
    level.linedefs.forEach((line, index) => {
        const t = lineTrigger(line.special);
        if (!t || t.action === 'teleport' || t.action === 'exit') return;
        if (t.activation === 'door') {
            const back = line.left === NO_SIDE ? undefined : level.sideSectors[line.left];
            if (back !== undefined) add(back, index);
        } else if (line.tag !== 0) {
            level.sectors.forEach((s, i) => s.tag === line.tag && add(i, index));
        }
    });
    return openers;
}

/** Each locked door sector and the key colours that open it (any one of them does). */
export function doorLocks(level: Level): Map<number, KeyColour[]> {
    const locked = new Map<number, KeyColour[]>();
    for (const [sector, lines] of sectorOpeners(level)) {
        const keys = lines.map(i => keyOf(level.linedefs[i]?.special ?? 0));
        const colours = keys.filter(k => k !== undefined);
        /* an unlocked opener (no key) opens it whatever the others need */
        if (colours.length === keys.length) locked.set(sector, [...new Set(colours)]);
    }
    return locked;
}

/** The one colour a locked door's pin is tinted by, or none (unlocked, any key, or several). */
export function doorTint(colours: readonly KeyColour[] | undefined) {
    const [only] = colours ?? [];
    return colours?.length === 1 && only !== 'any' ? only : undefined;
}
