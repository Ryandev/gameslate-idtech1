/*
 * WAD archive reader: header, directory, lump lookup and map discovery (doomwiki.org/wiki/WAD).
 * Reads by range: the directory up front, each lump only when something asks for its bytes, so a
 * whole IWAD never has to be in memory (or copied into the plugin sandbox) at once.
 */
import { Bytes } from '@mabelguide/sdk';

const HEADER_BYTES = 12;
const DIR_ENTRY_BYTES = 16;
const LUMP_NAME_BYTES = 8;

export type WadKind = 'IWAD' | 'PWAD';

/** Where a WAD's bytes come from: a file the core opened, or bytes already in memory. */
export interface WadSource {
    readonly size: number;
    read(offset: number, length: number): Bytes;
}

export function bytesSource(data: Uint8Array): WadSource {
    const bytes = new Bytes(data);
    return { size: data.length, read: (offset, length) => bytes.subarray(offset, offset + length) };
}

export interface Lump {
    name: string;
    size: number;
    /** read from the source on first use */
    readonly data: Bytes;
}

export interface Wad {
    kind: WadKind;
    lumps: Lump[];
}

export type MapFormat = 'doom' | 'hexen' | 'udmf';

export interface WadMap {
    /** Marker lump name, upper case: `E1M1`, `MAP01`. */
    name: string;
    format: MapFormat;
    /** The map's lumps by name (THINGS, LINEDEFS, ...), read when used. */
    lumps: Map<string, Lump>;
}

/* Lumps that may follow a binary-format map marker; anything else ends the map. */
const BINARY_MAP_LUMPS = new Set([
    'THINGS',
    'LINEDEFS',
    'SIDEDEFS',
    'VERTEXES',
    'SEGS',
    'SSECTORS',
    'NODES',
    'SECTORS',
    'REJECT',
    'BLOCKMAP',
    'BEHAVIOR',
    'SCRIPTS',
]);

const UDMF_END = 'ENDMAP';

function readLumpName(data: Bytes, off: number): string {
    const raw = data.subarray(off, off + LUMP_NAME_BYTES);
    const nul = raw.indexOf(0);
    return raw
        .subarray(0, nul === -1 ? LUMP_NAME_BYTES : nul)
        .toString('latin1')
        .toUpperCase();
}

function readKind(data: Bytes, label: string): WadKind {
    const magic = data.subarray(0, 4).toString('latin1');
    if (magic === 'IWAD' || magic === 'PWAD') return magic;
    throw new Error(`${label}: not a WAD (magic ${JSON.stringify(magic)})`);
}

function lazyLump(source: WadSource, name: string, off: number, size: number): Lump {
    let data: Bytes | undefined;
    return {
        name,
        size,
        get data() {
            data ??= source.read(off, size);
            return data;
        },
    };
}

/** Parses a WAD's header and directory. Throws on anything that points outside the file. */
export function readWad(input: WadSource | Uint8Array, label: string): Wad {
    const source = input instanceof Uint8Array ? bytesSource(input) : input;
    if (source.size < HEADER_BYTES) throw new Error(`${label}: too short for a WAD header`);
    const header = source.read(0, HEADER_BYTES);
    const kind = readKind(header, label);
    const count = header.readInt32LE(4);
    const dirOff = header.readInt32LE(8);
    if (count < 0 || dirOff < HEADER_BYTES || dirOff + count * DIR_ENTRY_BYTES > source.size) {
        throw new Error(`${label}: directory (${count} lumps at ${dirOff}) lies outside the file`);
    }
    const dir = source.read(dirOff, count * DIR_ENTRY_BYTES);
    const lumps: Lump[] = [];
    for (let i = 0; i < count; i++) {
        const entry = i * DIR_ENTRY_BYTES;
        const off = dir.readInt32LE(entry);
        const size = dir.readInt32LE(entry + 4);
        const name = readLumpName(dir, entry + 8);
        if (size < 0 || off < 0 || off + size > source.size) {
            throw new Error(`${label}: lump ${i} (${name}) lies outside the file`);
        }
        lumps.push(lazyLump(source, name, off, size));
    }
    return { kind, lumps };
}

/** The last lump with this name: later lumps override earlier ones, as in the engine. */
export function findLump(wad: Wad, name: string): Bytes | undefined {
    return wad.lumps.filter(l => l.name === name).pop()?.data;
}

function collectBinaryMap(lumps: Lump[], start: number): { map: Map<string, Lump>; next: number } {
    const map = new Map<string, Lump>();
    let i = start;
    for (let lump = lumps[i]; lump && BINARY_MAP_LUMPS.has(lump.name); lump = lumps[++i]) {
        map.set(lump.name, lump);
    }
    return { map, next: i };
}

function collectUdmfMap(
    lumps: Lump[],
    start: number,
    marker: string,
): { map: Map<string, Lump>; next: number } {
    const map = new Map<string, Lump>();
    for (let i = start; i < lumps.length; i++) {
        const lump = lumps[i];
        if (!lump) break;
        if (lump.name === UDMF_END) return { map, next: i + 1 };
        map.set(lump.name, lump);
    }
    throw new Error(`UDMF map ${marker} has no ${UDMF_END}`);
}

/**
 * Every map in the WAD, in directory order. A map is a marker lump followed by THINGS (binary
 * Doom/Hexen format) or TEXTMAP (UDMF); the engine finds maps the same way, so the marker's name
 * is not checked against ExMy/MAPxx.
 */
export function findMaps(wad: Wad): WadMap[] {
    const maps: WadMap[] = [];
    const { lumps } = wad;
    let i = 0;
    while (i < lumps.length) {
        const marker = lumps[i];
        const first = lumps[i + 1]?.name;
        if (!marker || (first !== 'THINGS' && first !== 'TEXTMAP')) {
            i++;
            continue;
        }
        if (first === 'TEXTMAP') {
            const { map, next } = collectUdmfMap(lumps, i + 1, marker.name);
            maps.push({ name: marker.name, format: 'udmf', lumps: map });
            i = next;
            continue;
        }
        const { map, next } = collectBinaryMap(lumps, i + 1);
        maps.push({
            name: marker.name,
            format: map.has('BEHAVIOR') ? 'hexen' : 'doom',
            lumps: map,
        });
        i = next;
    }
    return maps;
}

/** Maps across an IWAD and PWADs: a later WAD's map replaces the whole map of the same name. */
export function mergeMaps(wads: Wad[]): WadMap[] {
    const byName = new Map<string, WadMap>();
    for (const wad of wads) for (const map of findMaps(wad)) byName.set(map.name, map);
    return [...byName.values()];
}
