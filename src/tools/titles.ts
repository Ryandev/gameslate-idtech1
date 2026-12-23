/* Map titles from lumps that carry them: UMAPINFO `levelname`, BEX `[STRINGS]` HUSTR_* in DEHACKED. */
import { findLump, findMaps, type Wad } from './wad.js';

const UMAPINFO_ENTRY = /^\s*map\s+(\w+)\s*\{([^}]*)\}/gim;
const UMAPINFO_LEVELNAME = /levelname\s*=\s*"([^"]*)"/i;
/* HUSTR_E1M1 (Doom) or HUSTR_1 (Doom II's MAP01). */
const BEX_HUSTR = /^\s*HUSTR_(E\dM\d|\d+)\s*=\s*(.+?)\s*$/gim;

function bexMapName(key: string): string {
    return /^\d+$/.test(key) ? `MAP${key.padStart(2, '0')}` : key.toUpperCase();
}

export function parseUmapinfoTitles(text: string): Map<string, string> {
    const titles = new Map<string, string>();
    for (const [, map, body] of text.matchAll(UMAPINFO_ENTRY)) {
        const title = UMAPINFO_LEVELNAME.exec(body ?? '')?.[1];
        if (map && title) titles.set(map.toUpperCase(), title);
    }
    return titles;
}

export function parseBexTitles(text: string): Map<string, string> {
    const titles = new Map<string, string>();
    for (const [, key, title] of text.matchAll(BEX_HUSTR)) {
        if (key && title) titles.set(bexMapName(key), title);
    }
    return titles;
}

/**
 * Titles by upper-case map name; later WADs override earlier ones. A WAD's own lumps override what
 * `named` says of it (the re-release's menu, menu-titles.ts), and its UMAPINFO overrides its BEX.
 * A map a later WAD replaces loses the name its own WAD gave the one before it, but keeps one from
 * a WAD that only names maps (the port reads those whatever the order of the files).
 */
export function findTitles(
    wads: readonly { wad: Wad; named?: ReadonlyMap<string, string> | undefined }[],
): Map<string, string> {
    const titles = new Map<string, string>();
    /* the maps whose title came from the WAD that holds the map */
    const namedByOwn = new Set<string>();
    for (const { wad, named } of wads) {
        const own = new Set(findMaps(wad).map(m => m.name));
        for (const map of own) if (namedByOwn.delete(map)) titles.delete(map);
        const dehacked = findLump(wad, 'DEHACKED');
        const umapinfo = findLump(wad, 'UMAPINFO');
        for (const [map, title] of [
            ...(named ?? []),
            ...(dehacked ? parseBexTitles(dehacked.toString('latin1')) : []),
            ...(umapinfo ? parseUmapinfoTitles(umapinfo.toString('latin1')) : []),
        ]) {
            titles.set(map, title);
            if (own.has(map)) namedByOwn.add(map);
            else namedByOwn.delete(map);
        }
    }
    return titles;
}
