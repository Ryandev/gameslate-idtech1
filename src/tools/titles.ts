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
 * Titles by upper-case map name; later WADs override earlier ones, and a map a later WAD replaces
 * loses the name of the one it replaced. A WAD's own lumps override what
 * `named` says of it (the re-release's menu, menu-titles.ts), and its UMAPINFO overrides its BEX.
 */
export function findTitles(
    wads: readonly { wad: Wad; named?: ReadonlyMap<string, string> | undefined }[],
): Map<string, string> {
    const titles = new Map<string, string>();
    for (const { wad, named } of wads) {
        for (const map of findMaps(wad)) titles.delete(map.name);
        for (const [k, v] of named ?? []) titles.set(k, v);
        const dehacked = findLump(wad, 'DEHACKED');
        const umapinfo = findLump(wad, 'UMAPINFO');
        if (dehacked)
            for (const [k, v] of parseBexTitles(dehacked.toString('latin1'))) titles.set(k, v);
        if (umapinfo)
            for (const [k, v] of parseUmapinfoTitles(umapinfo.toString('latin1'))) titles.set(k, v);
    }
    return titles;
}
