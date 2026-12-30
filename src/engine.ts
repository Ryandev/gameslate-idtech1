/*
 * Test helper: the pinned dsda-doom itself, run on this machine with no window or sound, playing a
 * WAD's own attract demos, and its memory as the core hands it to the plugin. A child process's
 * memory is this process's to read (/proc/<pid>/mem), and its settings go to a throwaway home.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Bytes, guard, guardNotNull } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';

const PAGE_FLOOR = 0x10000n;
const POLL_MS = 50;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export interface Engine {
    memory: GameMemory;
    child: ChildProcess;
    stop(): void;
}

function buildIdOf(exe: string): string {
    const notes = execFileSync('readelf', ['-n', exe], { encoding: 'utf8' });
    const id = /Build ID: ([0-9a-f]+)/.exec(notes)?.[1];
    guardNotNull(id, `${exe} has no build id`);
    return id;
}

function symbolsOf(exe: string): Map<string, bigint> {
    const table = execFileSync('nm', [exe], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return new Map(
        [...table.matchAll(/^([0-9a-f]+) \w (\S+)$/gm)].map(([, at, name]) => [
            name ?? '',
            BigInt(`0x${at ?? '0'}`),
        ]),
    );
}

/* where the executable was loaded: the start of its first mapping */
function findBase(pid: number, exe: string): bigint | undefined {
    const line = fs
        .readFileSync(`/proc/${pid}/maps`, 'utf8')
        .split('\n')
        .find(l => l.endsWith(exe));
    return line === undefined ? undefined : BigInt(`0x${line.split('-')[0] ?? ''}`);
}

/**
 * Starts `dir`'s dsda-doom (any libraries this machine lacks in its `lib/`) on this WAD, its settings
 * and stats under `home`, and waits until it is loaded. It plays the WAD's demos in turn, or only
 * the lump `demo` names (then it ends). With `found` it isn't told the WAD: it finds it by itself,
 * in the folder DOOMWADDIR names.
 */
export async function startEngine(
    {
        dir,
        wad,
        home,
        found = false,
    }: { dir: string; wad: string; home: string; found?: boolean },
    demo?: string,
): Promise<Engine> {
    const exe = path.join(fs.realpathSync(dir), 'dsda-doom');
    const buildId = buildIdOf(exe);
    const symbols = symbolsOf(exe);
    const args = [
        ...(found ? [] : ['-iwad', wad]),
        ...['-nosound', '-window', '-vidmode', 'sw'],
        ...(demo ? ['-playdemo', demo] : []),
    ];
    const child = spawn(exe, args, {
        cwd: dir,
        stdio: 'ignore',
        env: {
            HOME: home,
            ...(found ? { DOOMWADDIR: path.dirname(wad) } : {}),
            LD_LIBRARY_PATH: path.join(dir, 'lib'),
            SDL_VIDEODRIVER: 'dummy',
            SDL_AUDIODRIVER: 'dummy',
        },
    });
    const { pid } = child;
    guardNotNull(pid, 'dsda-doom did not start');
    /* the memory is opened once the process is dsda-doom: before its exec it is this one's fork,
     * and the file stays on that memory */
    let base = findBase(pid, exe);
    while (base === undefined) {
        guard(child.exitCode === null, 'dsda-doom stopped before it loaded');
        await sleep(POLL_MS);
        base = findBase(pid, exe);
    }
    const loadedAt = base;
    const fd = fs.openSync(`/proc/${pid}/mem`, 'r');
    return {
        child,
        stop: () => {
            fs.closeSync(fd);
            child.kill();
        },
        memory: {
            buildId,
            commandLine: [exe, ...args],
            moduleBase: 0n,
            refreshMappings: () => undefined,
            isValidRange: at => at > PAGE_FLOOR,
            resolveSymbol: name => {
                const at = symbols.get(name);
                return at === undefined ? null : loadedAt + at;
            },
            read: (at, length) => {
                guard(length > 0, `a read of ${length} bytes`);
                const buf = Buffer.alloc(length);
                try {
                    return fs.readSync(fd, buf, 0, length, at) === length ? new Bytes(buf) : null;
                } catch {
                    /* an address not mapped (yet): the core's reader answers null too */
                    return null;
                }
            },
        },
    };
}
