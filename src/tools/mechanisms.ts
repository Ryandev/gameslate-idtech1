/*
 * Doors and switches as map pins: one pin per door (a locked one tinted by its key's colour) and
 * one per switch or shootable trigger, labelled by what it moves. Their descriptions tell the AI
 * what opens a door elsewhere, and what a switch opens and where.
 */
import type { MapLandmark } from '@mabelguide/sdk';
import { doorOpenedFlag, switchUsedFlag } from '../guide-flags.js';
import { NO_SIDE, getSector, getSectorAt, type Level, type Linedef, type Vertex } from './level.js';
import { doorLocks, doorTint } from './door-locks.js';
import { relativeTo } from './secrets.js';
import { interiorPoint, type Edge } from './sectors.js';
import {
    ML_SECRET,
    isOneTimeSwitch,
    isSecretSector,
    lineRole,
    lineTrigger,
    PLAYER_HEIGHT,
    type KeyColour,
    type LineTrigger,
    type TriggerAction,
} from './specials.js';
import { distance } from './distance.js';

/* A switch's pin sits this far in front of its wall, so it doesn't land inside it. */
const SWITCH_INSET = 16;

type Tint = NonNullable<MapLandmark['tint']>;
const KEY_TINT: Record<Exclude<KeyColour, 'any'>, Tint> = {
    blue: 'blue',
    yellow: 'yellow',
    red: 'red',
};
const KEY_NAME: Record<Exclude<KeyColour, 'any'>, string> = {
    blue: 'Blue',
    yellow: 'Yellow',
    red: 'Red',
};

const SWITCH_LABEL: Record<TriggerAction, string> = {
    door: 'Door Switch',
    lift: 'Lift Switch',
    floor: 'Floor Switch',
    stairs: 'Stairs Switch',
    ceiling: 'Ceiling Switch',
    teleport: 'Teleport Switch',
    exit: 'Exit Switch',
};
const MOVES: Record<TriggerAction, string> = {
    door: 'Opens a door',
    lift: 'Lowers a lift',
    floor: 'Moves a floor',
    stairs: 'Raises stairs',
    ceiling: 'Moves a ceiling',
    teleport: 'Works a teleporter',
    exit: 'Ends the level',
};
const HOW: Record<LineTrigger['activation'], string> = {
    switch: 'pressing a switch',
    walk: 'walking over a line',
    shoot: 'shooting a wall',
    door: 'pressing Use on it',
};

const sideSectorOf = (level: Level, side: number) =>
    side === NO_SIDE ? undefined : level.sideSectors[side];

function keyOf(line: Linedef): Exclude<KeyColour, 'any'> | undefined {
    const role = lineRole(line.special);
    return role.role === 'keyDoor' && role.key !== 'any' ? role.key : undefined;
}

const midpoint = (a: Vertex, b: Vertex): Vertex => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function floorAt(level: Level, p: Vertex): number {
    return getSector(level, getSectorAt(level, p.x, p.y)).floor;
}

interface MechanismContext {
    /** the map's location id, which its live flags are named by */
    mapId: string;
    /** the map's other pins, to describe places by */
    named: readonly MapLandmark[];
}

interface DoorInfo {
    key?: Exclude<KeyColour, 'any'>;
    manual: boolean;
    openedBy: Linedef[];
    /** the face the player presses Use on (a door opened by hand) */
    face?: Linedef;
}

/* A door is hidden when a line around it is drawn as plain wall on the automap, and a secret
 * door when it also opens onto a secret area. */
function doorLook(level: Level, sector: number): { hidden: boolean; secret: boolean } {
    let hidden = false;
    let secret = false;
    for (const line of level.linedefs) {
        const sides = [sideSectorOf(level, line.right), sideSectorOf(level, line.left)];
        if (!sides.includes(sector)) continue;
        if (line.flags & ML_SECRET) hidden = true;
        const other = sides.find(s => s !== undefined && s !== sector);
        if (other !== undefined && isSecretSector(getSector(level, other).special))
            secret = true;
    }
    /* Doom often flags the door itself as the secret (a closet behind a fake wall) */
    if (isSecretSector(getSector(level, sector).special)) secret = true;
    return { hidden, secret: hidden && secret };
}

function doorLabel(level: Level, sector: number, info: DoorInfo): string {
    if (info.key) return `${KEY_NAME[info.key]} Key Door`;
    const look = doorLook(level, sector);
    return look.secret ? 'Secret Door' : look.hidden ? 'Hidden Door' : 'Door';
}

/* Door sectors: the far side of a door you open by hand, or a sector a remote door trigger opens. */
function doorSectors(level: Level): Map<number, DoorInfo> {
    const doors = new Map<number, DoorInfo>();
    const entry = (s: number) => {
        const d = doors.get(s) ?? { manual: false, openedBy: [] };
        doors.set(s, d);
        return d;
    };
    for (const line of level.linedefs) {
        const t = lineTrigger(line.special);
        if (!t || t.action !== 'door') continue;
        if (t.activation === 'door') {
            const back = sideSectorOf(level, line.left);
            if (back === undefined) continue;
            const d = entry(back);
            d.manual = true;
            d.face ??= line;
        } else if (line.tag !== 0) {
            level.sectors.forEach((s, i) => {
                if (s.tag !== line.tag) return;
                const d = entry(i);
                d.openedBy.push(line);
            });
        }
    }
    /* the key, by the rule the route graph uses too (door-locks.ts) */
    const locks = doorLocks(level);
    for (const [sector, d] of doors) {
        const key = doorTint(locks.get(sector));
        if (key) d.key = key;
    }
    return doors;
}

function doorContext(
    level: Level,
    info: DoorInfo,
    named: readonly MapLandmark[],
): string | undefined {
    const parts: string[] = [];
    if (info.key) parts.push(`Needs the ${info.key} key.`);
    const trigger = info.openedBy[0];
    const t = trigger && lineTrigger(trigger.special);
    if (trigger && t) {
        const a = level.vertices[trigger.v1];
        const b = level.vertices[trigger.v2];
        const where = a && b ? relativeTo(midpoint(a, b), named) : undefined;
        parts.push(`Opened by ${HOW[t.activation]}${where ? ` ${where}` : ''}.`);
    }
    return parts.length ? parts.join(' ') : undefined;
}

function doorPins(
    level: Level,
    edges: Edge[][],
    { mapId, named }: MechanismContext,
): MapLandmark[] {
    const pins: MapLandmark[] = [];
    for (const [sector, info] of doorSectors(level)) {
        /* on the face you press Use on; a door only opened from elsewhere sits in its middle */
        const fa = info.face && level.vertices[info.face.v1];
        const fb = info.face && level.vertices[info.face.v2];
        const point = fa && fb ? midpoint(fa, fb) : interiorPoint(edges[sector] ?? []);
        if (!point) continue;
        const context = doorContext(level, info, named);
        const { floor, ceiling } = getSector(level, sector);
        pins.push({
            id: `door_${sector}`,
            label: doorLabel(level, sector, info),
            world: [point.x, floor, point.y],
            kind: 'poi',
            category: 'doors',
            /* one the level starts with open isn't one the player opens */
            ...(ceiling - floor < PLAYER_HEIGHT
                ? { collectedBy: { flag: doorOpenedFlag(mapId, sector) } }
                : {}),
            ...(info.key ? { tint: KEY_TINT[info.key] } : {}),
            ...(context ? { context } : {}),
        });
    }
    return pins;
}

/* Where a switch's targets are: the first tagged sector's middle, said relative to other pins. */
function switchContext(
    level: Level,
    sw: { line: Linedef; t: LineTrigger },
    edges: Edge[][],
    named: readonly MapLandmark[],
): string {
    const { line, t } = sw;
    const target = level.sectors.findIndex(s => line.tag !== 0 && s.tag === line.tag);
    const point = target >= 0 ? interiorPoint(edges[target] ?? []) : undefined;
    const where = point ? relativeTo(point, named) : undefined;
    const key = keyOf(line);
    return `${MOVES[t.action]}${where ? ` ${where}` : ''}.${key ? ` Needs the ${key} key.` : ''}`;
}

function switchPins(
    level: Level,
    edges: Edge[][],
    { mapId, named }: MechanismContext,
): MapLandmark[] {
    const pins: MapLandmark[] = [];
    level.linedefs.forEach((line, index) => {
        const t = lineTrigger(line.special);
        if (!t || (t.activation !== 'switch' && t.activation !== 'shoot') || t.action === 'exit')
            return;
        const a = level.vertices[line.v1];
        const b = level.vertices[line.v2];
        if (!a || !b) return;
        /* the front (right) side faces the player: step in from the wall that way */
        const len = distance(b.x - a.x, b.y - a.y) || 1;
        const m = midpoint(a, b);
        const at = {
            x: m.x + ((b.y - a.y) / len) * SWITCH_INSET,
            y: m.y - ((b.x - a.x) / len) * SWITCH_INSET,
        };
        const key = keyOf(line);
        pins.push({
            id: `switch_${index}`,
            label: t.activation === 'shoot' ? 'Shootable Switch' : SWITCH_LABEL[t.action],
            world: [at.x, floorAt(level, at), at.y],
            kind: 'poi',
            category: 'switches',
            ...(isOneTimeSwitch(line.special)
                ? { collectedBy: { flag: switchUsedFlag(mapId, index) } }
                : {}),
            ...(key ? { tint: KEY_TINT[key] } : {}),
            context: switchContext(level, { line, t }, edges, named),
        });
    });
    return pins;
}

/**
 * Door and switch pins, described relative to the map's other pins. A one-time switch is ticked as
 * the live source sees it used (switches-live.ts), and a door as it sees it opened (doors-live.ts):
 * the category stays a place (catalogue.ts), since most doors are gone through again.
 */
export function mechanismPins(
    level: Level,
    edges: Edge[][],
    context: MechanismContext,
): MapLandmark[] {
    return [...doorPins(level, edges, context), ...switchPins(level, edges, context)];
}
