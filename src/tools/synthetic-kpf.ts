/* Test helper: a small stored zip in memory, like the re-release's Common.kpf, and its menu script. */

/** `method` 0 is stored; `comment` is the archive's own, after the directory. */
export function buildKpf(
    entries: { name: string; data: string; method?: number }[],
    comment = '',
): Buffer {
    const parts: Buffer[] = [];
    const directory: Buffer[] = [];
    let offset = 0;
    for (const { name, data, method = 0 } of entries) {
        const bytes = Buffer.from(data, 'latin1');
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(name.length, 26);
        /* an extra field in the local header alone, as zip tools write: the data starts after it */
        local.writeUInt16LE(4, 28);
        /* and an extra field and a comment in the directory, which the next entry comes after */
        const extra = Buffer.alloc(6, 0xdd);
        const note = Buffer.alloc(3, 0xcc);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(method, 10);
        /* the compressed size: another number, so a reader that takes it for the size is caught */
        central.writeUInt32LE(bytes.length + 1, 20);
        central.writeUInt32LE(bytes.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt16LE(extra.length, 30);
        central.writeUInt16LE(note.length, 32);
        central.writeUInt32LE(offset, 42);
        const file = Buffer.concat([local, Buffer.from(name, 'latin1'), Buffer.alloc(4, 0xee), bytes]);
        parts.push(file);
        directory.push(central, Buffer.from(name, 'latin1'), extra, note);
        offset += file.length;
    }
    const dir = Buffer.concat(directory);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(dir.length, 12);
    end.writeUInt32LE(offset, 16);
    end.writeUInt16LE(comment.length, 20);
    return Buffer.concat([...parts, dir, end, Buffer.from(comment, 'latin1')]);
}

export type MenuMaps = Record<string, Record<string, { name: string; lump: string }[]>>;

/** The menu's script: its levels in a JSON.parse('…') between others, minified as it ships. */
export function menuScript(maps: MenuMaps): string {
    const literal = (value: unknown) =>
        `JSON.parse('${JSON.stringify(value).replace(/['\\]/g, c => `\\${c}`)}')`;
    return [
        `const a=${literal({ other: "it's" })}`,
        `const b=${literal({ episodes: { doom: {} }, maps })}`,
        `const c=${literal({ last: 1 })}`,
    ].join(';');
}

export const menuKpf = (maps: MenuMaps): Buffer =>
    buildKpf([
        { name: 'mapdb.json', data: '{}' },
        { name: 'menu/index.js', data: menuScript(maps) },
        { name: 'progs/x.shader', data: 'void main(){}' },
    ]);
