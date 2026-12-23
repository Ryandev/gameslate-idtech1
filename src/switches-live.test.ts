import { describe, expect, it } from 'vitest';
import { rawSnapshot } from './decode-fixture.js';
import { decodeDoomSnapshot } from './decode.js';
import { fakeDoom, setGlobal, setLineSpecial, setSectorFlags, type FakeMemory } from './fake-dsda.js';
import { DSDA_0_30_1 as O } from './offsets.js';
import pack from './pack.js';
import { doomPlugin } from './source.js';

const S1_OPEN_DOOR = 103;
const G1_RAISE_FLOOR = 24;
const SR_OPEN_DOOR = 61;
const W1_OPEN_DOOR = 2;
const USED = 0;

const setSwitches = (mem: FakeMemory, first: number, third: number) => {
    setLineSpecial(mem, 1, first);
    setLineSpecial(mem, 3, third);
};

/* of the fake's four lines, 1 and 3 are one-time switches, 0 a one-time line walked over and 2 a
 * switch that works again and again */
function level(levelTime: number): FakeMemory {
    const mem = fakeDoom();
    setGlobal(mem, 'leveltime', levelTime);
    setLineSpecial(mem, 0, W1_OPEN_DOOR);
    setLineSpecial(mem, 2, SR_OPEN_DOOR);
    setSwitches(mem, S1_OPEN_DOOR, G1_RAISE_FLOOR);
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
            const line = /^doom2\.map01\.switch_used\.(\d+)$/.exec(flag)?.[1];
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
        setSwitches(mem, S1_OPEN_DOOR, USED);
        expect(poll()).toEqual({ 1: false, 3: true });
        setSwitches(mem, USED, USED);
        expect(poll()).toEqual({ 1: true, 3: true });
    });

    it('says nothing of one used before the level was first seen', () => {
        const mem = level(700);
        setSwitches(mem, USED, G1_RAISE_FLOOR);
        expect(switchesOn(mem.memory())()).toEqual({ 3: false });
    });

    it('unticks them when the level starts again, finding one that was used when first seen', () => {
        const mem = level(700);
        setSwitches(mem, USED, G1_RAISE_FLOOR);
        const poll = switchesOn(mem.memory());
        poll();
        setSwitches(mem, S1_OPEN_DOOR, G1_RAISE_FLOOR);
        setGlobal(mem, 'leveltime', 5);
        expect(poll()).toEqual({ 1: false, 3: false });
    });

    it('goes by the save when one is loaded, from earlier or later in the level', () => {
        const mem = level(700);
        const poll = switchesOn(mem.memory());
        poll();
        setSwitches(mem, USED, G1_RAISE_FLOOR);
        setGlobal(mem, 'leveltime', 300);
        expect(poll()).toEqual({ 1: true, 3: false });
        setSwitches(mem, S1_OPEN_DOOR, USED);
        setGlobal(mem, 'leveltime', 9000);
        expect(poll()).toEqual({ 1: false, 3: true });
    });

    /* the engine sets the clock to 0, then makes the level's lines and fills them in */
    it('looks again at a level first seen while it was loading', () => {
        const mem = level(0);
        setSwitches(mem, 0, 0);
        const poll = switchesOn(mem.memory());
        expect(poll()).toEqual({});
        setSwitches(mem, S1_OPEN_DOOR, G1_RAISE_FLOOR);
        setGlobal(mem, 'leveltime', 3);
        expect(poll()).toEqual({ 1: false, 3: false });
    });

    it('finds the secrets of a level first seen while it was loading', () => {
        const mem = level(0);
        const setSecrets = (first: number, second: number) => {
            setSectorFlags(mem, 1, first);
            setSectorFlags(mem, 2, second);
        };
        setSecrets(0, 0);
        const session = doomPlugin.createSession(mem.memory());
        const secrets = () => session?.poll()?.flagSets?.secrets;
        const none = secrets();
        /* sector 1 a secret found, 2 one still to find */
        setSecrets(O.secf.wasSecret, O.secf.wasSecret | O.secf.secret);
        setGlobal(mem, 'leveltime', 3);
        expect(none).toEqual([0]);
        expect(secrets()).toEqual([0b10]);
    });

    it("ticks a demo's switches too, on the level it plays", () => {
        const mem = level(700);
        setGlobal(mem, 'demoplayback', 1);
        const poll = switchesOn(mem.memory());
        poll();
        setSwitches(mem, USED, G1_RAISE_FLOOR);
        expect(poll()).toEqual({ 1: true, 3: false });
    });

    it('forgets the last level’s switches on the next', () => {
        const mem = level(700);
        const poll = switchesOn(mem.memory());
        poll();
        setSwitches(mem, S1_OPEN_DOOR, 0);
        setGlobal(mem, 'gamemap', 2);
        expect(poll()).toEqual({});
        setGlobal(mem, 'gamemap', 1);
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
    });

    it('calls a used switch\'s pin "Activated"', () => {
        const switches = pack.catalogue.pinCategories?.find(c => c.id === 'switches');
        expect(switches?.doneWord).toBe('Activated');
    });
});
