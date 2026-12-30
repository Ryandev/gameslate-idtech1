import type { GameState } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';
import { describe, expect, it } from 'vitest';
import {
    HEAD,
    IMP,
    INFO_IMP,
    addCrowd,
    crowdAt,
    fakeDoom,
    linkThing,
    setGlobal,
    unreadableAt,
    type FakeMemory,
} from './fake-dsda.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import { doomPlugin } from './source.js';
import { readThings } from './things.js';

const CROWD_SIZE = 1000;
/* what a poll reads beside the level's objects: the globals, the player, the WADs and the like */
const OTHER_READS = 45;
const PAGE_BYTES = 4096n;

function crowded(size = CROWD_SIZE): FakeMemory {
    const mem = fakeDoom();
    addCrowd(mem, size);
    return mem;
}

/* every call that leaves the sandbox, a readMany as the one it is */
function counted(memory: GameMemory) {
    let calls = 0;
    const read: GameMemory['read'] = (...args) => {
        calls++;
        return memory.read(...args);
    };
    const readMany: GameMemory['readMany'] = (...args) => {
        calls++;
        return memory.readMany?.(...args) ?? [];
    };
    return {
        memory: { ...memory, read, readMany },
        since: () => {
            const n = calls;
            calls = 0;
            return n;
        },
    };
}

/* the walk object by object, as it was made until 2026-12-29: what the paged one must equal */
const oneByOne = (mem: FakeMemory) => {
    const memory = mem.memory();
    return readThings({
        addr: name => mem.symbols.get(name) ?? -1n,
        bytes: (at, length) => {
            const bytes = memory.read(at, length);
            if (!bytes) throw new Error(`no bytes at 0x${at.toString(16)}`);
            return bytes;
        },
    });
};
const enemyAt = (state: GameState | null | undefined, at: bigint) =>
    state?.enemies?.find(e => e.id === `mobj_${at.toString(16)}`);

describe("DOOM-41: the level's objects are read by the page", () => {
    it('reads a level of a thousand in few calls, and fewer once it knows where they lie', () => {
        const { memory, since } = counted(crowded().memory());
        const session = doomPlugin.createSession(memory);
        expect(session?.poll()?.enemies).toHaveLength(CROWD_SIZE + 1);
        /* one a page: eight objects to each, and one or two for each of the hundred that lie apart;
         * the level's own tables are read this once too */
        expect(since()).toBeLessThan(CROWD_SIZE / 8 + (2 * CROWD_SIZE) / 10 + OTHER_READS);
        expect(session?.poll()?.enemies).toHaveLength(CROWD_SIZE + 1);
        expect(since()).toBeLessThan(OTHER_READS);
    });

    it('says what a walk object by object says, on the first poll and the next', () => {
        const mem = crowded(50);
        const things = oneByOne(mem).filter(t => t.doomednum === 3001);
        const expected = things.map(t => [`mobj_${t.addr.toString(16)}`, t.x / 65536, t.health, t.fullHealth ?? undefined]);
        expect(expected).toHaveLength(51);
        /* some run over a page's end, or the join of two pages isn't tried */
        const over = things.filter(t => (t.addr % PAGE_BYTES) + BigInt(O.mobj.readBytes) > PAGE_BYTES);
        expect(over.length).toBeGreaterThan(0);
        const session = doomPlugin.createSession(mem.memory());
        for (const poll of ['first', 'next'])
            expect(
                session?.poll()?.enemies?.map(e => [e.id, e.x, e.health?.left, e.health?.full]),
                poll,
            ).toEqual(expected);
    });

    it('keeps where the objects lay, never what was read there', () => {
        const mem = crowded(20);
        const session = doomPlugin.createSession(mem.memory());
        expect(enemyAt(session?.poll(), crowdAt(3))?.health?.left).toBe(4);
        mem.at(crowdAt(3) + BigInt(O.mobj.health), 4).writeInt32LE(1);
        /* and one gone from the list is gone, though its page is read still */
        linkThing(mem, crowdAt(4), crowdAt(6));
        const next = session?.poll();
        expect(enemyAt(next, crowdAt(3))?.health?.left).toBe(1);
        expect(enemyAt(next, crowdAt(4))).toBeDefined();
        expect(enemyAt(next, crowdAt(5))).toBeUndefined();
    });

    it('drops the poll when any one page fails, first seen or known already', () => {
        const mem = crowded(40);
        const start = (at: bigint) => at - (at % PAGE_BYTES);
        const objects = [HEAD, IMP, INFO_IMP, ...Array.from({ length: 40 }, (_, n) => crowdAt(n))];
        const ends = objects.slice(3).map(at => at + BigInt(O.mobj.readBytes) - 1n);
        const pages = new Set([...objects, ...ends].map(start));
        expect(pages.size).toBeGreaterThan(10);
        for (const page of pages) {
            const failing = unreadableAt(mem.memory(), page);
            expect(doomPlugin.createSession(failing.memory)?.poll(), `first, ${page}`).toBeNull();
            expect(failing.tries()).toBeGreaterThan(0);
            let now = mem.memory();
            const session = doomPlugin.createSession({
                ...now,
                read: (at, length) => now.read(at, length),
                readMany: (all, length) => now.readMany?.(all, length) ?? [],
            });
            expect(session?.poll()).not.toBeNull();
            now = failing.memory;
            expect(session?.poll(), `known, ${page}`).toBeNull();
            /* and reads again once it can */
            now = mem.memory();
            expect(session?.poll()?.enemies).toHaveLength(41);
        }
    });

    describe("when the engine's clock moves while the objects are read", () => {
        /* each of the first `moves` page reads after the first poll ends with the clock a step on
         * and the Imp's health changed: 11 after one, 12 after two */
        const moving = (moves: number) => {
            const mem = crowded(20);
            const memory = mem.memory();
            let moved = 0;
            let started = false;
            const session = doomPlugin.createSession({
                ...memory,
                readMany: (all, length) => {
                    const pages = memory.readMany?.(all, length) ?? [];
                    if (started && moved < moves) {
                        moved++;
                        setGlobal(mem, 'leveltime', 700 + moved);
                        mem.at(IMP + BigInt(O.mobj.health), 4).writeInt32LE(10 + moved);
                    }
                    return pages;
                },
            });
            const before = enemyAt(session?.poll(), IMP)?.health?.left;
            started = true;
            return { before, state: session?.poll(), moved: () => moved };
        };

        it('drops the poll when it moves every time', () => {
            const { before, state, moved } = moving(Infinity);
            expect(before).toBeGreaterThan(12);
            expect(state).toBeNull();
            expect(moved()).toBeGreaterThan(1);
        });

        it('takes the second try when it moves once, never the first', () => {
            const { before, state, moved } = moving(1);
            expect(before).toBeGreaterThan(12);
            expect(moved()).toBe(1);
            expect(enemyAt(state, IMP)?.health?.left).toBe(11);
        });
    });

    it.each([
        ['comes back to an object before its head', crowdAt(2)],
        ['breaks off', 0n],
        ['leads to memory that is gone', 0x7f0000000000n],
        ['leads to no address at all', 0xffffffffffffffffn],
    ])('drops the poll, and ends, when the list %s', (_what, next) => {
        const mem = crowded(20);
        const session = doomPlugin.createSession(mem.memory());
        expect(session?.poll()).not.toBeNull();
        linkThing(mem, crowdAt(12), next);
        expect(session?.poll()).toBeNull();
        expect(doomPlugin.createSession(mem.memory())?.poll()).toBeNull();
        linkThing(mem, crowdAt(12), crowdAt(13));
        expect(session?.poll()?.enemies).toHaveLength(21);
    });
});
