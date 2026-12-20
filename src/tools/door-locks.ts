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

/** Each locked door sector and the key colours that open it (any one of them does). */
export function doorLocks(level: Level): Map<number, KeyColour[]> {
    const locked = new Map<number, KeyColour[]>();
    const open = new Set<number>();
    const opener = (sector: number, key: KeyColour | undefined) => {
        if (!key) open.add(sector);
        else {
            const colours = locked.get(sector) ?? [];
            if (!colours.includes(key)) colours.push(key);
            locked.set(sector, colours);
        }
    };
    for (const line of level.linedefs) {
        const t = lineTrigger(line.special);
        if (!t || t.action === 'teleport' || t.action === 'exit') continue;
        const key = keyOf(line.special);
        if (t.activation === 'door') {
            const back = line.left === NO_SIDE ? undefined : level.sideSectors[line.left];
            if (back !== undefined) opener(back, key);
        } else if (line.tag !== 0) {
            level.sectors.forEach((s, i) => s.tag === line.tag && opener(i, key));
        }
    }
    for (const sector of open) locked.delete(sector);
    return locked;
}

/** The one colour a locked door's pin is tinted by, or none (unlocked, any key, or several). */
export function doorTint(colours: readonly KeyColour[] | undefined) {
    const [only] = colours ?? [];
    return colours?.length === 1 && only !== 'any' ? only : undefined;
}
