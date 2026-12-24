import { describe, expect, it } from 'vitest';
import { rawSnapshot } from './decode-fixture.js';
import { decodeDoomSnapshot } from './decode.js';
import {
    countUse,
    fakeDoom,
    loadLine,
    setBackSector,
    setFrontSideSpecial,
    setGlobal,
    setLineSpecial,
    setLineTag,
    setSector,
    type FakeMemory,
} from './fake-dsda.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import pack from './pack.js';
import { doomPlugin } from './source.js';
import { doorOpener } from './tools/specials.js';

const TAG = 7;
/* the door's sector, and the line that works it; sector 1's door is worked by line 2 */
const DOOR = 2;
const LINE = 1;
const TALL = 72;
/* DR doors: plain, and blue-locked */
const DR = 1;
const DR_BLUE = 26;

/* a shut door in sector 2 worked by line 1: by its face (`face`), else by its tag */
function level(special: number, face = false): FakeMemory {
    const mem = fakeDoom();
    loadLine(mem, LINE, special);
    if (face) setBackSector(mem, LINE, DOOR);
    else setLineTag(mem, LINE, TAG);
    setSector(mem, DOOR, { tag: TAG });
    return mem;
}

const rise = (mem: FakeMemory, sector = DOOR) =>
    setSector(mem, sector, { ceiling: TALL, moving: true });
const shut = (mem: FakeMemory, sector = DOOR) =>
    setSector(mem, sector, { ceiling: 0, moving: false });
/* the clocks run on, a poll later */
function pass(mem: FakeMemory, tics: number): void {
    for (const clock of ['leveltime', 'gametic'] as const) {
        const at = mem.symbols.get(clock);
        if (at === undefined) throw new Error(`no ${clock}`);
        setGlobal(mem, clock, mem.at(at, 4).readInt32LE(0) + tics);
    }
}

/** Polls, and gives each door's flag by its sector; undefined when the poll is dropped. */
function doorsOn(memory: ReturnType<FakeMemory['memory']>) {
    const session = doomPlugin.createSession(memory);
    return () => {
        const state = session?.poll();
        if (!state) return undefined;
        const doors: Record<string, boolean> = {};
        for (const [flag, value] of Object.entries(state.flags)) {
            const sector = /^doom2\.map0\d\.door_opened\.(\d+)$/.exec(flag)?.[1];
            if (sector) doors[sector] = value;
        }
        return doors;
    };
}
const firstLook = (mem: FakeMemory) => doorsOn(mem.memory())();

describe('DOOM-32: doors opened', () => {
    it('ticks a door as it is pressed, and keeps the tick once it shuts again', () => {
        const mem = level(DR, true);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({ [DOOR]: false });
        countUse(mem, LINE);
        rise(mem);
        expect(poll()).toEqual({ [DOOR]: true });
        shut(mem);
        expect(poll()).toEqual({ [DOOR]: true });
        /* one that attaches only now says so too */
        expect(firstLook(mem)).toEqual({ [DOOR]: true });
    });

    it('leaves a door a monster opened for a while', () => {
        const mem = level(DR, true);
        const poll = doorsOn(mem.memory());
        rise(mem);
        expect(poll()).toEqual({ [DOOR]: false });
        shut(mem);
        expect(poll()).toEqual({ [DOOR]: false });
    });

    it('ticks a door a monster opened once the player walks through it', () => {
        const mem = level(DR, true);
        const poll = doorsOn(mem.memory());
        rise(mem);
        expect(poll()).toEqual({ [DOOR]: false });
        /* the engine counts crossing the door's face as it does a press */
        countUse(mem, LINE);
        expect(poll()).toEqual({ [DOOR]: true });
        shut(mem);
        expect(firstLook(mem)).toEqual({ [DOOR]: true });
    });

    it("says nothing of a door a shot wall opens again and again, until it's seen open", () => {
        const mem = level(46);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({});
        rise(mem);
        expect(poll()).toEqual({ [DOOR]: true });
        shut(mem);
        expect(poll()).toEqual({ [DOOR]: true });
    });

    it('ticks one that stands open with nobody seen to open it, and not one ajar', () => {
        const mem = level(DR, true);
        setSector(mem, DOOR, { floor: 24, ceiling: 24 + 55 });
        expect(firstLook(mem)).toEqual({ [DOOR]: false });
        setSector(mem, DOOR, { ceiling: 24 + 56 });
        expect(firstLook(mem)).toEqual({ [DOOR]: true });
    });

    it("counts a press on a locked door only once it's been seen open", () => {
        const mem = level(DR_BLUE, true);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({ [DOOR]: false });
        /* without its key, or with it before GameSlate saw the level: no telling */
        countUse(mem, LINE);
        expect(poll()).toEqual({});
        rise(mem);
        expect(poll()).toEqual({ [DOOR]: true });
        shut(mem);
        expect(poll()).toEqual({ [DOOR]: true });
        expect(firstLook(mem)).toEqual({});
    });

    it('ticks every door of a one-time trigger once it is spent, however late it is first seen', () => {
        /* W1 raise a door, D1 open a blue one, S1 open a door, G1 Boom raise */
        for (const special of [4, 32, 103, 0x3c04]) {
            const mem = level(special, special === 32);
            expect(firstLook(mem), `${special}`).toEqual({ [DOOR]: false });
            /* tried without its key, say: nothing spent */
            if (special !== 0x3c04) countUse(mem, LINE);
            expect(firstLook(mem), `${special} tried`).toEqual({ [DOOR]: false });
            setLineSpecial(mem, LINE, 0);
            expect(firstLook(mem), `${special} spent`).toEqual({ [DOOR]: true });
        }
        /* a monster walked over the first */
        const mem = level(4);
        setLineSpecial(mem, LINE, 0);
        expect(firstLook(mem)).toEqual({ [DOOR]: false });
    });

    it('works every sector with the tag, and no other', () => {
        const mem = level(103);
        setSector(mem, 0, { tag: TAG });
        setSector(mem, 1, { tag: TAG + 1 });
        countUse(mem, LINE);
        setLineSpecial(mem, LINE, 0);
        expect(firstLook(mem)).toEqual({ 0: true, [DOOR]: true });
    });

    it('forgets them when the level starts again or an older or later save is loaded', () => {
        const opened = () => {
            const mem = level(DR_BLUE, true);
            const poll = doorsOn(mem.memory());
            countUse(mem, LINE);
            rise(mem);
            expect(poll()).toEqual({ [DOOR]: true });
            shut(mem);
            return { mem, poll };
        };
        const earlier = opened();
        setGlobal(earlier.mem, 'leveltime', 300);
        expect(earlier.poll()).toEqual({});
        const later = opened();
        setGlobal(later.mem, 'leveltime', 9000);
        expect(later.poll()).toEqual({});
        /* a poll as late, with the game running on meanwhile, is no save */
        const slow = opened();
        pass(slow.mem, 8300);
        expect(slow.poll()).toEqual({ [DOOR]: true });
    });

    /* packed WADs share sidedefs: the side keeps the special of the last line that has it */
    it('keeps what works a door through an older save where another line shares its front side', () => {
        /* W1 raise a door, its side shared with an SR switch that shuts one */
        const mem = level(4);
        setFrontSideSpecial(mem, LINE, 42);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({ [DOOR]: false });
        countUse(mem, LINE);
        setLineSpecial(mem, LINE, 0);
        setGlobal(mem, 'leveltime', 300);
        expect(poll()).toEqual({ [DOOR]: true });
        /* first seen only now, there's no telling */
        expect(firstLook(mem)).toEqual({});
    });

    it('takes a plain line that shares a door line’s front side for nothing', () => {
        const mem = level(DR, true);
        setFrontSideSpecial(mem, 2, DR);
        setBackSector(mem, 2, DOOR);
        rise(mem);
        expect(firstLook(mem)).toEqual({ [DOOR]: false });
    });

    it('works no door by a line without a tag', () => {
        const mem = level(63);
        setLineTag(mem, LINE, 0);
        setSector(mem, DOOR, { tag: 0 });
        expect(firstLook(mem)).toEqual({});
    });

    it('says nothing as the same level starts again', () => {
        const mem = level(DR, true);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({ [DOOR]: false });
        setGlobal(mem, 'leveltime', 0);
        expect(poll()).toEqual({});
    });

    it('forgets a door seen opened on the next level, later though its clock is', () => {
        const mem = level(DR, true);
        countUse(mem, LINE);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({ [DOOR]: true });
        loadLine(mem, LINE, DR_BLUE);
        setGlobal(mem, 'gamemap', 2);
        pass(mem, 100);
        expect(poll()).toEqual({});
    });

    it('forgets the last level’s doors on the next, and says nothing while it loads', () => {
        const mem = level(DR, true);
        countUse(mem, LINE);
        const poll = doorsOn(mem.memory());
        expect(poll()).toEqual({ [DOOR]: true });
        setGlobal(mem, 'gamemap', 2);
        setGlobal(mem, 'leveltime', 0);
        expect(poll()).toEqual({});
        loadLine(mem, LINE, 0);
        loadLine(mem, 2, DR);
        setBackSector(mem, 2, 1);
        setGlobal(mem, 'leveltime', 3);
        expect(poll()).toEqual({ 1: false });
    });

    it("drops the poll when a door or its line can't be read", () => {
        const memory = level(DR, true).memory();
        for (const length of [
            O.sector.ceilingdata + 8 - O.sector.floorheight,
            O.line.playerActivations + 1 - O.line.special,
        ]) {
            const poll = doorsOn({
                ...memory,
                read: (at, bytes) => (bytes === length ? null : memory.read(at, bytes)),
            });
            expect(poll()).toBeUndefined();
        }
    });

    it('streams none from an engine whose doors aren’t read', () => {
        const { flags } = decodeDoomSnapshot(rawSnapshot());
        expect(Object.keys(flags).filter(k => k.includes('door_opened'))).toEqual([]);
    });

    it("calls an opened door's pin \"Opened\", and still a place to go", () => {
        const doors = pack.catalogue.pinCategories?.find(c => c.id === 'doors');
        expect(doors).toMatchObject({ doneWord: 'Opened', stillAPlace: true });
        const others = pack.catalogue.pinCategories?.filter(c => c.id !== 'doors') ?? [];
        expect(others.filter(c => c.stillAPlace)).toEqual([]);
    });
});

describe('DOOM-32: what a use of a door line says', () => {
    it.each([
        /* the door's own face, plain */
        [1, true, 'sure'],
        [117, true, 'sure'],
        [0x3c07, true, 'sure'],
        /* a switch in a wall, and one on a line with another side, which may be pressed from behind */
        [63, false, 'sure'],
        [63, true, 'tried'],
        [0x3c03, false, 'sure'],
        /* locked: the vanilla ones, and Boom's */
        [27, true, 'tried'],
        [99, false, 'tried'],
        [0x3807, true, 'tried'],
        /* walked over: a press on the line counts too, and does nothing */
        [90, true, 'tried'],
        [0x3c01, true, 'tried'],
        /* Boom's shot again and again */
        [0x3c05, false, 'tried'],
        /* once: W1, S1, D1, G1, locked or not */
        [2, true, 'once'],
        [103, false, 'once'],
        [31, true, 'once'],
        [133, false, 'once'],
        [0x3c00, true, 'once'],
        [0x3c26, true, 'once'],
        [0x3806, true, 'once'],
        [0x3824, false, 'once'],
        [46, false, 'tried'],
        /* closing, or closing for a while */
        [3, true, 'none'],
        [16, true, 'none'],
        [42, false, 'none'],
        [0x3c43, false, 'none'],
        [0x3c60, true, 'none'],
    ] as const)('type %i, two-sided %s: %s', (special, twoSided, says) => {
        expect(doorOpener(special, twoSided)).toBe(says);
    });
});
