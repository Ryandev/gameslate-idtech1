/*
 * Level names for the maps whose WADs carry none: id's re-release leaves Doom's and Doom II's out
 * of doom.wad and doom2.wad (its other campaigns' WADs have a UMAPINFO, titles.ts), but its own
 * menu names every level. The menu is a script inside Common.kpf, the zip beside the WADs, with
 * the names in one JSON literal: {"maps":{"doom":{"1":[{"name":"E1M1: …","lump":"E1M1"},…]}}}.
 * Read from the player's file, so no list of names is committed.
 */
import { Bytes, guard, type InputFile } from '@mabelguide/sdk';
import { z } from 'zod';

export const MENU_ARCHIVE = 'common.kpf';
const MENU_SCRIPT = 'menu/index.js';

/* PKWARE's APPNOTE.TXT: the end-of-central-directory record, a central entry, a local header */
const END = { signature: 0x06054b50, bytes: 22, count: 10, size: 12, offset: 16, maxComment: 0xffff };
const ENTRY = {
    signature: 0x02014b50,
    bytes: 46,
    method: 10,
    size: 24,
    nameLength: 28,
    extraLength: 30,
    commentLength: 32,
    localOffset: 42,
};
const LOCAL = { signature: 0x04034b50, bytes: 30, nameLength: 26, extraLength: 28 };
const STORED = 0;

const LITERAL_START = "JSON.parse('";
const MAPS_KEY = '"maps":{"doom":';

const MenuSchema = z.object({
    /* campaign → episode → its levels */
    maps: z.record(z.record(z.array(z.object({ name: z.string().min(1), lump: z.string().min(1) })))),
});

/** Titles by upper-case map name, by campaign (`doom`, `doom2`, …: its WAD's file name). */
export type MenuTitles = ReadonlyMap<string, ReadonlyMap<string, string>>;

const readBytes = (file: InputFile, offset: number, length: number): Bytes => {
    guard(offset >= 0 && offset + length <= file.size, 'a record points outside the file');
    return new Bytes(file.read(offset, length));
};

function centralDirectory(file: InputFile): { directory: Bytes; count: number } {
    const tailBytes = Math.min(file.size, END.bytes + END.maxComment);
    const tail = readBytes(file, file.size - tailBytes, tailBytes);
    for (let at = tailBytes - END.bytes; at >= 0; at--) {
        if (tail.readUInt32LE(at) !== END.signature) continue;
        return {
            directory: readBytes(
                file,
                tail.readUInt32LE(at + END.offset),
                tail.readUInt32LE(at + END.size),
            ),
            count: tail.readUInt16LE(at + END.count),
        };
    }
    throw new Error('not a zip');
}

/* The archive's entry of this name. Only stored ones: the re-release compresses nothing. */
function storedEntry(file: InputFile, name: string): Bytes {
    const { directory, count } = centralDirectory(file);
    let at = 0;
    for (let i = 0; i < count; i++) {
        guard(directory.readUInt32LE(at) === ENTRY.signature, 'a broken directory');
        const nameEnd = at + ENTRY.bytes + directory.readUInt16LE(at + ENTRY.nameLength);
        if (directory.toString('latin1', at + ENTRY.bytes, nameEnd) === name) {
            guard(directory.readUInt16LE(at + ENTRY.method) === STORED, `${name} is compressed`);
            const local = directory.readUInt32LE(at + ENTRY.localOffset);
            const header = readBytes(file, local, LOCAL.bytes);
            guard(header.readUInt32LE(0) === LOCAL.signature, `${name} isn't where the directory says`);
            const data =
                local +
                LOCAL.bytes +
                header.readUInt16LE(LOCAL.nameLength) +
                header.readUInt16LE(LOCAL.extraLength);
            return readBytes(file, data, directory.readUInt32LE(at + ENTRY.size));
        }
        at =
            nameEnd +
            directory.readUInt16LE(at + ENTRY.extraLength) +
            directory.readUInt16LE(at + ENTRY.commentLength);
    }
    throw new Error(`it has no ${name}`);
}

/* The JSON inside the script's JSON.parse('…') that holds the level lists. */
function levelsLiteral(script: string): string {
    const key = script.indexOf(MAPS_KEY);
    const open = key < 0 ? -1 : script.lastIndexOf(LITERAL_START, key);
    guard(open >= 0, `${MENU_SCRIPT} lists no levels`);
    const start = open + LITERAL_START.length;
    let end = start;
    while (end < script.length && script[end] !== "'") end += script[end] === '\\' ? 2 : 1;
    /* a single-quoted JS string: \' and \\ are its own escapes, the rest are JSON's */
    return script.slice(start, end).replace(/\\(['\\])/g, '$1');
}

/** The level names in the re-release's menu. Throws, saying why, on an archive without them. */
export function readMenuTitles(archive: InputFile): MenuTitles {
    const script = storedEntry(archive, MENU_SCRIPT).toString('latin1');
    const { maps } = MenuSchema.parse(JSON.parse(levelsLiteral(script)));
    return new Map(
        Object.entries(maps).map(([campaign, episodes]) => [
            campaign,
            new Map(
                Object.values(episodes)
                    .flat()
                    .map(level => [level.lump.toUpperCase(), level.name]),
            ),
        ]),
    );
}
