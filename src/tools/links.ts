/*
 * How a map's pins connect, both ways: a switch opens a door (the door is opened by it), a switch
 * gives access to a secret, a secret is reached through a door. The card shows these and the AI
 * gets them with pin ids, so "how do I open that secret door?" can name the switch and route to it.
 */
import type { MapLandmark } from '@mabelguide/sdk';
import { NO_SIDE, type Level } from './level.js';
import { lineTrigger, type TriggerAction } from './specials.js';

const OPENS: Record<TriggerAction, string> = {
    door: 'Opens',
    lift: 'Lowers a lift to',
    floor: 'Moves the floor to',
    stairs: 'Raises stairs to',
    ceiling: 'Opens the way to',
    teleport: 'Teleports to',
    exit: 'Ends the level at',
};

/* A secret's door: the secret itself (Doom often flags the door), next to it, or one room away. */
const SECRET_DOOR_STEPS = 2;

/** The sector and every sector within `steps` crossings of it. */
function withinSteps(start: number, near: Map<number, Set<number>>, steps: number): Set<number> {
    const seen = new Set([start]);
    let frontier = [start];
    for (let step = 0; step < steps; step++) {
        frontier = frontier.flatMap(s =>
            [...(near.get(s) ?? [])].filter(n => !seen.has(n) && seen.add(n)),
        );
    }
    return seen;
}

/** Sectors that share a line with each sector. */
function neighbours(level: Level): Map<number, Set<number>> {
    const out = new Map<number, Set<number>>();
    const side = (s: number) => (s === NO_SIDE ? undefined : level.sideSectors[s]);
    for (const line of level.linedefs) {
        const a = side(line.right);
        const b = side(line.left);
        if (a === undefined || b === undefined || a === b) continue;
        (out.get(a) ?? out.set(a, new Set()).get(a))?.add(b);
        (out.get(b) ?? out.set(b, new Set()).get(b))?.add(a);
    }
    return out;
}

function addLink(pin: MapLandmark | undefined, label: string, to: string): void {
    if (!pin || pin.id === to) return;
    pin.links ??= [];
    if (!pin.links.some(l => l.to === to && l.label === label)) pin.links.push({ label, to });
}

/* What a moved sector leads to: its own door or secret pin, else a secret beside it (a lift up
 * to a secret ledge). */
function targetsOf(
    sector: number,
    byId: Map<string, MapLandmark>,
    near: Map<number, Set<number>>,
): MapLandmark[] {
    const own = byId.get(`door_${sector}`) ?? byId.get(`secret_${sector}`);
    if (own) return [own];
    return [...(near.get(sector) ?? [])].flatMap(n => {
        const secret = byId.get(`secret_${n}`);
        return secret ? [secret] : [];
    });
}

/** Adds `links` to the map's switch, door and secret pins (in place). */
export function linkPins(level: Level, pins: readonly MapLandmark[]): void {
    const byId = new Map(pins.map(p => [p.id, p]));
    const near = neighbours(level);
    for (const pin of pins) {
        const line = pin.id.startsWith('switch_')
            ? level.linedefs[Number(pin.id.slice(7))]
            : undefined;
        const t = line && lineTrigger(line.special);
        if (!line || !t || line.tag === 0) continue;
        level.sectors.forEach((s, i) => {
            if (s.tag !== line.tag) return;
            for (const target of targetsOf(i, byId, near)) {
                addLink(pin, OPENS[t.action], target.id);
                addLink(
                    target,
                    target.id.startsWith('door_') ? 'Opened by' : 'Reached using',
                    pin.id,
                );
            }
        });
    }
    for (const pin of pins) {
        if (!pin.id.startsWith('secret_')) continue;
        for (const n of withinSteps(Number(pin.id.slice(7)), near, SECRET_DOOR_STEPS)) {
            const door = byId.get(`door_${n}`);
            if (!door) continue;
            addLink(pin, 'Through', door.id);
            addLink(door, 'Leads to', pin.id);
        }
    }
}
