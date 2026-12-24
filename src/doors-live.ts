/*
 * Which of the level's doors have been opened (DOOM-32), for the Map's door pins. Most doors shut
 * again by themselves, so a door's height says little: the engine counts each line a player presses or
 * walks over, and saves the counts, so a door opened before GameSlate saw the level is known too. A
 * use that may have done nothing (a lock, a press on a line that is to be walked over) counts only
 * once the door has been seen open.
 */
import { doorOpenedFlag } from './guide-flags.js';
import { readTable, type LevelLine, type LineMemory } from './level-lines.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { doorOpener, lineTrigger, PLAYER_HEIGHT, type DoorOpener } from './tools/specials.js';

const FIXED_ONE = 65536;

interface DoorLine {
    opener: DoorOpener;
    /** the engine counts presses and crossings, never shots */
    shot: boolean;
}

/** A door sector of the level, and the lines that work it, by linedef index. */
export interface LevelDoor {
    sector: number;
    lines: Map<number, DoorLine>;
}

/* the sectors a door line works: the one behind a door's own face, else every one with its tag, as
 * the Map's pins have it (mechanisms.ts) */
function sectorsOf(line: LevelLine, sectorTags: readonly number[]): number[] {
    if (lineTrigger(line.special)?.activation === 'door')
        return line.backSector === undefined ? [] : [line.backSector];
    if (line.tag === 0) return [];
    return sectorTags.flatMap((tag, sector) => (tag === line.tag ? [sector] : []));
}

function readSectorTags(mem: LineMemory): number[] {
    const sectors = readTable(mem, {
        base: 'sectors',
        count: 'numsectors',
        rowBytes: O.sector.sizeof,
    });
    return Array.from({ length: sectors?.count ?? 0 }, (_, i) =>
        sectors ? sectors.bytes.readUInt16LE(i * O.sector.sizeof + O.sector.tag) : 0,
    );
}

/**
 * The level's doors by sector. `known` is what an earlier look at the same level found: a line
 * known then stays as it was, since a used line whose front side another line shares can't be told
 * again.
 */
export function findDoors(
    mem: LineMemory,
    lines: readonly LevelLine[],
    known: readonly LevelDoor[],
): LevelDoor[] {
    const tags = readSectorTags(mem);
    const doors = new Map(known.map(d => [d.sector, d.lines]));
    const knownLines = new Set(known.flatMap(d => [...d.lines.keys()]));
    for (const line of lines) {
        const trigger = lineTrigger(line.special);
        if (trigger?.action !== 'door' || knownLines.has(line.index)) continue;
        const opener = doorOpener(line.special, line.backSector !== undefined);
        for (const sector of sectorsOf(line, tags)) {
            const own = doors.get(sector) ?? new Map<number, DoorLine>();
            own.set(line.index, { opener, shot: trigger.activation === 'shoot' });
            doors.set(sector, own);
        }
    }
    return [...doors].map(([sector, own]) => ({ sector, lines: own }));
}

/** A door sector: opened, not opened, or no telling (undefined). */
export interface DoorState {
    sector: number;
    opened: boolean | undefined;
}

type Use = 'opened' | 'tried' | 'unused';

function readUse(mem: LineMemory, base: bigint, index: number, line: DoorLine): Use {
    const from = O.line.special;
    const row = mem.bytes(
        base + BigInt(index * O.line.sizeof + from),
        O.line.playerActivations + 1 - from,
    );
    const spent = row.readUInt16LE(0) === 0;
    const used = row.readUInt8(O.line.playerActivations - from) > 0;
    /* spent, yet not of a kind that is: its front side keeps another line's special */
    if (spent && line.opener !== 'once') return used ? 'tried' : 'unused';
    switch (line.opener) {
        case 'none':
            return 'unused';
        case 'once':
            return spent && (used || line.shot) ? 'opened' : 'unused';
        case 'sure':
            return used ? 'opened' : 'unused';
        case 'tried':
            return used || line.shot ? 'tried' : 'unused';
    }
}

/* whether the player fits under the door now, and whether it stands so, with nothing moving it */
function readOpening(mem: LineMemory, base: bigint, sector: number) {
    const from = O.sector.floorheight;
    const row = mem.bytes(
        base + BigInt(sector * O.sector.sizeof + from),
        O.sector.ceilingdata + 8 - from,
    );
    const height =
        row.readInt32LE(O.sector.ceilingheight - from) - row.readInt32LE(0);
    const passable = height >= PLAYER_HEIGHT * FIXED_ONE;
    const atRest = row.readBigUInt64LE(O.sector.ceilingdata - from) === 0n;
    return { passable, standsOpen: passable && atRest };
}

/** Whether each door has been opened; `seen` are the ones already seen opened in this run of the level. */
export function readDoors(
    mem: LineMemory,
    doors: readonly LevelDoor[],
    seen: ReadonlySet<number>,
): DoorState[] {
    const lineBase = mem.ptr('lines');
    const sectorBase = mem.ptr('sectors');
    if (lineBase === null || sectorBase === null) return [];
    return doors.map(({ sector, lines }) => {
        if (seen.has(sector)) return { sector, opened: true };
        const { passable, standsOpen } = readOpening(mem, sectorBase, sector);
        const uses = new Set([...lines].map(([i, line]) => readUse(mem, lineBase, i, line)));
        const tried = uses.has('tried');
        if (standsOpen || uses.has('opened') || (tried && passable)) return { sector, opened: true };
        return { sector, opened: tried ? undefined : false };
    });
}

/** The flags the Map's door pins tick from; none for a door there's no telling of. */
export const doorFlags = (mapId: string, doors: readonly DoorState[]): Record<string, boolean> =>
    Object.fromEntries(
        doors.flatMap(d =>
            d.opened === undefined ? [] : [[doorOpenedFlag(mapId, d.sector), d.opened]],
        ),
    );
