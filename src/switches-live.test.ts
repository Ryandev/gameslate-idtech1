import { describe, expect, it } from 'vitest';
import { guardNotNull } from '@gameslate/sdk';
import { rawSnapshot } from './decode-fixture.js';
import { decodeDoomSnapshot } from './decode.js';
import { fakeDoom, loadLine, setFrontSideSpecial, setGlobal, setLineSpecial, setSectorFlags, type FakeMemory } from './fake-dsda.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import pack from './pack.js';
import { doomPlugin } from './source.js';

const S1_OPEN_DOOR = 103;
const G1_RAISE_FLOOR = 24;
const SR_OPEN_DOOR = 61;
const W1_OPEN_DOOR = 2;

/* of the fake's four lines, 1 and 3 are one-time switches, 0 a one-time line walked over and 2 a
 * switch that works again and again */
function loadLevel(mem: FakeMemory): void {
    loadLine(mem, 0, W1_OPEN_DOOR);
    loadLine(mem, 1, S1_OPEN_DOOR);
    loadLine(mem, 2, SR_OPEN_DOOR);
    loadLine(mem, 3, G1_RAISE_FLOOR);
}
/* the engine zeroes the level's tables before it fills them in, the clock at 0 */
function clearLevel(mem: FakeMemory): void {
    setGlobal(mem, 'leveltime', 0);
    for (const line of [0, 1, 2, 3]) loadLine(mem, line, 0);
}
const use = (mem: FakeMemory, line: number) => setLineSpecial(mem, line, 0);

function level(levelTime: number): FakeMemory {
    const mem = fakeDoom();
    setGlobal(mem, 'leveltime', levelTime);
    loadLevel(mem);
    return mem;
}

/** Polls, and gives each switch's flag by its line; undefined when the poll is dropped. */
function switchesOn(memory: ReturnType<FakeMemory['memory']>) {
    const session = doomPlugin.createSession(memory);
    return () => {
        const state = session?.poll();
        if (!state) return undefined;
        const used: Record<string, boolean> = {};
        for (const [flag, value] of Object.entries(state.flags)) {
            const line = /^doom2\.map0\d\.switch_used\.(\d+)$/.exec(flag)?.[1];
            if (line) used[line] = value;
        }
        return used;
    };
}

describe('DOOM-25: one-time switches used', () => {
    it('ticks each as it is used, and follows no other line', () => {
        const mem = level(700);
        const poll = switchesOn(mem.memory());
        expect(poll()).toEqual({ 1: false, 3: false });
        use(mem, 3);
        /* a one-time line walked over is spent the same way, and is no switch */
        use(mem, 0);
        expect(poll()).toEqual({ 1: false, 3: true });
        use(mem, 1);
        expect(poll()).toEqual({ 1: true, 3: true });
    });

    it('ticks one used before the level was first seen, and no line walked over', () => {
        const mem = level(700);
        use(mem, 0);
        use(mem, 1);
        expect(switchesOn(mem.memory())()).toEqual({ 1: true, 3: false });
    });

    it('unticks them when the level starts again', () => {
        const mem = level(700);
        use(mem, 1);
        const poll = switchesOn(mem.memory());
        expect(poll()).toEqual({ 1: true, 3: false });
        loadLevel(mem);
        setGlobal(mem, 'leveltime', 5);
        expect(poll()).toEqual({ 1: false, 3: false });
    });

    it('goes by the save when one is loaded, from earlier or later in the level', () => {
        const mem = level(700);
        const poll = switchesOn(mem.memory());
        poll();
        use(mem, 1);
        setGlobal(mem, 'leveltime', 300);
        expect(poll()).toEqual({ 1: true, 3: false });
        loadLevel(mem);
        use(mem, 3);
        setGlobal(mem, 'leveltime', 9000);
        expect(poll()).toEqual({ 1: false, 3: true });
    });

    /* packed WADs share sidedefs: the side keeps the special of the last line that has it */
    it('keeps a tick through an older save where another line shares the switch’s front side', () => {
        const mem = level(700);
        setFrontSideSpecial(mem, 1, SR_OPEN_DOOR);
        const poll = switchesOn(mem.memory());
        expect(poll()).toEqual({ 1: false, 3: false });
        use(mem, 1);
        setGlobal(mem, 'leveltime', 300);
        expect(poll()).toEqual({ 1: true, 3: false });
        /* first seen only now, there is nothing to tell it by */
        expect(switchesOn(mem.memory())()).toEqual({ 3: false });
    });

    it('says nothing while the level loads, whether first seen then or started again', () => {
        const mem = level(700);
        const poll = switchesOn(mem.memory());
        expect(poll()).toEqual({ 1: false, 3: false });
        clearLevel(mem);
        expect(poll()).toEqual({});
        expect(switchesOn(mem.memory())()).toEqual({});
        loadLevel(mem);
        setGlobal(mem, 'leveltime', 3);
        expect(poll()).toEqual({ 1: false, 3: false });
    });

    it('finds the secrets of a level first seen while it was loading', () => {
        const mem = level(0);
        setSectorFlags(mem, 1, 0);
        setSectorFlags(mem, 2, 0);
        const session = doomPlugin.createSession(mem.memory());
        const secrets = () => session?.poll()?.flagSets?.secrets;
        const none = secrets();
        /* sector 1 a secret found, 2 one still to find */
        setSectorFlags(mem, 1, O.secf.wasSecret);
        setSectorFlags(mem, 2, O.secf.wasSecret | O.secf.secret);
        setGlobal(mem, 'leveltime', 3);
        expect(none).toEqual([0]);
        expect(secrets()).toEqual([0b10]);
    });

    /* each table the scan reads whole, by its length */
    it.each([
        ['sectors', 3 * O.sector.sizeof],
        ['lines', 4 * O.line.sizeof],
        ['sides', 7 * O.side.sizeof],
    ])('scans the next level again after one failed read of its %s', (_table, length) => {
        const mem = level(700);
        const memory = mem.memory();
        let failNext = false;
        const session = doomPlugin.createSession({
            ...memory,
            read: (at, bytes) => {
                if (!failNext || bytes !== length) return memory.read(at, bytes);
                failNext = false;
                return null;
            },
        });
        guardNotNull(session, 'no session');
        /* the first level's secret is sector 1, the next one's sector 2 */
        setSectorFlags(mem, 2, 0);
        expect(session.poll()?.flagSets?.secrets).toEqual([0b10]);
        setSectorFlags(mem, 1, 0);
        setSectorFlags(mem, 2, O.secf.wasSecret);
        setGlobal(mem, 'gamemap', 2);
        failNext = true;
        expect(session.poll()).toBeNull();
        expect(failNext).toBe(false);
        const state = session.poll();
        expect(state?.flagSets?.secrets).toEqual([0b100]);
        expect(state?.flags).toMatchObject({
            'doom2.map02.switch_used.1': false,
            'doom2.map02.switch_used.3': false,
        });
    });

    it("ticks a demo's switches too, on the level it plays", () => {
        const mem = level(700);
        setGlobal(mem, 'demoplayback', 1);
        const poll = switchesOn(mem.memory());
        poll();
        use(mem, 1);
        expect(poll()).toEqual({ 1: true, 3: false });
    });

    it('forgets the last level’s switches on the next', () => {
        const mem = level(700);
        const poll = switchesOn(mem.memory());
        poll();
        loadLine(mem, 3, 0);
        setGlobal(mem, 'gamemap', 2);
        expect(poll()).toEqual({ 1: false });
    });

    it('drops the poll when a line can’t be read', () => {
        const memory = level(700).memory();
        /* a switch's special is the only two bytes read alone */
        const poll = switchesOn({
            ...memory,
            read: (at, length) => (length === 2 ? null : memory.read(at, length)),
        });
        expect(poll()).toBeUndefined();
    });

    it('streams none from an engine whose lines aren’t read', () => {
        const { flags } = decodeDoomSnapshot(rawSnapshot());
        expect(Object.keys(flags).filter(k => k.includes('switch_used'))).toEqual([]);
        /* DOOM-26: said, so the Map's routes don't ask for one that may be used already */
        expect(flags).toMatchObject({ switches_unread: true });
        expect(decodeDoomSnapshot(rawSnapshot({ switches: [] })).flags).toMatchObject({
            switches_unread: false,
        });
    });

    it('calls a used switch\'s pin "Activated"', () => {
        const switches = pack.catalogue.pinCategories?.find(c => c.id === 'switches');
        expect(switches?.doneWord).toBe('Activated');
    });
});
