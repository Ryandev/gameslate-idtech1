/*
 * Where the player can reach a thing or a switch from: the sectors the level guide counts as
 * reaching a key or an exit (guide.ts), by the engine's own reach rules. DOOM-19.
 */
import { guardNotNull } from '@mabelguide/sdk';
import { distance } from './distance.js';
import { getSector, getSectorAt, sideSector, type Level, type Linedef, type Thing } from './level.js';
import { PLAYER_HEIGHT } from './specials.js';

/* mobjinfo's radius for every key (info.c); P_TouchSpecialThing's reach: an item up to the
 * player's height above their feet, or 8 below */
const KEY_RADIUS = 20;
const PICKUP_ABOVE = PLAYER_HEIGHT;
const PICKUP_BELOW = 8;

function distanceToLine(level: Level, line: Linedef, x: number, y: number): number {
    const a = level.vertices[line.v1];
    const b = level.vertices[line.v2];
    /* readLevel checks every reference, so only a hand-built level can miss one */
    guardNotNull(a, `${level.name}: no vertex #${line.v1}`);
    guardNotNull(b, `${level.name}: no vertex #${line.v2}`);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / length2));
    return distance(x - (a.x + t * dx), y - (a.y + t * dy));
}

/*
 * Where the player can pick a key up: its own sector, and any sector across a line its box
 * overlaps whose floor is within reach of its own (a key on a pedestal or behind a rail is
 * taken from beside it: the pickup is a touch of the two boxes, P_TouchSpecialThing). DOOM-19.
 */
export function pickupSectors(level: Level, thing: Thing): number[] {
    const own = getSectorAt(level, thing.x, thing.y);
    const floor = getSector(level, own).floor;
    const beside = level.linedefs.flatMap(line => {
        const front = sideSector(level, line, 0);
        const back = sideSector(level, line, 1);
        if (front === undefined || back === undefined) return [];
        const other = front === own ? back : back === own ? front : undefined;
        if (other === undefined || other === own) return [];
        if (distanceToLine(level, line, thing.x, thing.y) >= KEY_RADIUS) return [];
        const rise = floor - getSector(level, other).floor;
        return rise <= PICKUP_ABOVE && rise >= -PICKUP_BELOW ? [other] : [];
    });
    return [own, ...beside];
}

/* p_local.h: how far the player's use reaches */
const USERANGE = 64;

/* the middle of a line */
function midpoint(level: Level, line: Linedef): { x: number; y: number } {
    const a = level.vertices[line.v1];
    const b = level.vertices[line.v2];
    guardNotNull(a, `${level.name}: no vertex #${line.v1}`);
    guardNotNull(b, `${level.name}: no vertex #${line.v2}`);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/*
 * The sectors a switch is pressed from but its own: across a line of its alcove that is open at rest
 * (PTR_UseTraverse stops at a closed gap) and within use range of the switch (USERANGE). An alcove
 * that is a shut door has no open line, so nothing beside it counts. How high the alcove is above
 * the player doesn't matter: a use looks at no height.
 */
function besideSwitch(level: Level, line: Linedef, front: number): number[] {
    const alcove = getSector(level, front);
    const at = midpoint(level, line);
    return level.linedefs.flatMap(edge => {
        const a = sideSector(level, edge, 0);
        const b = sideSector(level, edge, 1);
        const other = a === front ? b : b === front ? a : undefined;
        if (other === undefined || other === front) return [];
        const there = getSector(level, other);
        const gap = Math.min(alcove.ceiling, there.ceiling) - Math.max(alcove.floor, there.floor);
        if (gap <= 0 || distanceToLine(level, edge, at.x, at.y) > USERANGE) return [];
        return [other];
    });
}

const once = (sectors: readonly number[]) => [...new Set(sectors)];

/** Where the player presses a switch from: in front of it, or beside the alcove it is in. */
export const pressSectors = (level: Level, line: Linedef, front: number): number[] =>
    once([front, ...besideSwitch(level, line, front)]);

/*
 * Where the player stands to press an exit switch: in front of it, or, when the switch sits in
 * an alcove too low to stand in, beside the alcove. DOOM-19.
 */
export function switchSectors(level: Level, exit: Linedef, front: number): number[] {
    const alcove = getSector(level, front);
    return alcove.ceiling - alcove.floor >= PLAYER_HEIGHT ? [front] : pressSectors(level, exit, front);
}
