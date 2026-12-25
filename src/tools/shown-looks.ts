/*
 * What each sector's floor may look like on the textured 3D map (mesh.ts), so its textures say no
 * more than the Outline's lines and shades do (DOOM-35). Which sectors and lines are drawn, which
 * are secret and at what height a floor lies are the Outline's own answers (svg.ts, heights.ts,
 * specials.ts); this file only picks the texture.
 */
import { isShut, shadedFloors } from './heights.js';
import { getSector, getSectorAt, sideSector, type Level } from './level.js';
import { sectorEdges, type Edge } from './sectors.js';
import { isSecretSector, ML_DONTDRAW, ML_SECRET, playerTeleport } from './specials.js';
import type { SectorLook } from './surfaces.js';

/**
 * A floor's look: a level's own texture and light, the Outline's secret colour, or its plain one
 * (ground reached only through a secret, whose texture would say what the secret holds).
 */
export type ShownLook = { kind: 'textured'; look: SectorLook } | { kind: 'secret' } | { kind: 'plain' };

const PLAYER_START = 1;
const TELEPORT_DESTINATION = 14;

interface Border {
    a: number;
    b: number;
    flags: number;
}

/* the lines between two different sectors */
const bordersOf = (level: Level): Border[] =>
    level.linedefs.flatMap(line => {
        const a = sideSector(level, line, 0);
        const b = sideSector(level, line, 1);
        return a === undefined || b === undefined || a === b ? [] : [{ a, b, flags: line.flags }];
    });

/* The ways on from each sector: across its lines, and through the teleporters on them. Heights and
 * locks don't count: a door opens, a lift goes down, and a window shows what is behind it. */
function waysOn(level: Level): Set<number>[] {
    const ways = level.sectors.map(() => new Set<number>());
    for (const { a, b } of bordersOf(level)) {
        ways[a]?.add(b);
        ways[b]?.add(a);
    }
    const landings = level.things
        .filter(t => t.type === TELEPORT_DESTINATION)
        .map(t => getSectorAt(level, t.x, t.y));
    for (const line of level.linedefs) {
        const kind = playerTeleport(line.special);
        const from = sideSector(level, line, 0);
        if (kind === 'none' || from === undefined) continue;
        const to =
            kind === 'thing'
                ? landings.filter(s => getSector(level, s).tag === line.tag)
                : level.linedefs
                      .filter(l => l !== line && l.tag === line.tag)
                      .flatMap(l => [sideSector(level, l, 0), sideSector(level, l, 1)]);
        for (const s of to) if (s !== undefined) ways[from]?.add(s);
    }
    return ways;
}

function reachedFrom(starts: number[], ways: Set<number>[], through: (s: number) => boolean) {
    const reached = new Set(starts);
    for (const at of reached) if (through(at)) ways[at]?.forEach(next => reached.add(next));
    return reached;
}

/** The sectors, not secret themselves, that the player comes to only through a secret one. */
export function sectorsBehindSecrets(level: Level): Set<number> {
    const isSecret = (s: number) => isSecretSector(getSector(level, s).special);
    const starts = level.things
        .filter(t => t.type === PLAYER_START)
        .map(t => getSectorAt(level, t.x, t.y));
    const ways = waysOn(level);
    const openly = reachedFrom(starts, ways, s => !isSecret(s) || starts.includes(s));
    const atAll = reachedFrom(starts, ways, () => true);
    return new Set([...atAll].filter(s => !openly.has(s) && !isSecret(s)));
}

const outlineArea = (edges: Edge[]) =>
    Math.abs(edges.reduce((sum, { from, to }) => sum + from.x * to.y - to.x * from.y, 0) / 2);

/**
 * Every sector's look, by its index. `drawn` is the sectors the Outline draws: one it leaves out
 * never gives its look to another.
 */
export function shownLooks(
    level: Level,
    own: readonly SectorLook[],
    drawn: ReadonlySet<number>,
): ShownLook[] {
    const behind = sectorsBehindSecrets(level);
    const floors = shadedFloors(level);
    const areas = sectorEdges(level).map(outlineArea);
    const area = (s: number) => areas[s] ?? 0;
    const shut = (s: number) => isShut(getSector(level, s));
    const isSecret = (s: number) => isSecretSector(getSector(level, s).special);
    const borders = bordersOf(level).filter(({ a, b }) => drawn.has(a) && drawn.has(b));

    /* Ground at one height whose dividing line the automap leaves out is one ground on the
     * Outline, so all of it looks as its largest piece does. */
    const pieceOf = level.sectors.map((_, s) => s);
    for (const { a, b, flags } of borders) {
        if (!(flags & ML_DONTDRAW) || floors[a] !== floors[b]) continue;
        if (![a, b].every(s => !isSecret(s) && !shut(s))) continue;
        const [from, to] = [pieceOf[a], pieceOf[b]];
        if (from === to || to === undefined) continue;
        pieceOf.forEach((p, s) => p === from && (pieceOf[s] = to));
    }
    const largest = new Map<number, number>();
    pieceOf.forEach((piece, s) => {
        const best = largest.get(piece);
        if (best === undefined || area(s) > area(best)) largest.set(piece, s);
    });

    /* A shut door behind a line that hides it looks as the largest room beside it does. */
    const hiddenDoors = new Set<number>();
    const roomBeside = new Map<number, number>();
    for (const { a, b, flags } of borders)
        for (const [door, room] of [
            [a, b],
            [b, a],
        ] as const) {
            if (!shut(door)) continue;
            if (flags & (ML_SECRET | ML_DONTDRAW)) hiddenDoors.add(door);
            if (shut(room) || isSecret(room)) continue;
            const best = roomBeside.get(door);
            if (best === undefined || area(room) > area(best)) roomBeside.set(door, room);
        }

    const looksAs = (s: number): number | undefined => {
        const from = hiddenDoors.has(s) ? roomBeside.get(s) : s;
        return from === undefined ? undefined : largest.get(pieceOf[from] ?? from);
    };
    return level.sectors.map((sector, s): ShownLook => {
        if (isSecretSector(sector.special)) return { kind: 'secret' };
        const from = behind.has(s) ? undefined : looksAs(s);
        const look = from === undefined ? undefined : own[from];
        return look ? { kind: 'textured', look } : { kind: 'plain' };
    });
}
