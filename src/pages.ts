import { Bytes, guard } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';

/*
 * The level's objects are read by the page they lie on, not one by one. Each read crosses the
 * sandbox, and object by object a level of 400 took about 900 crossings, longer than the engine's
 * 1/35 s step: the clock then moved during every sample, so each was made three times over, and
 * while maps were built that ran past the core's limit and stopped the live view (#21).
 *
 * A page is the unit memory is mapped in, so one is readable exactly when any byte of it is: an
 * object that can't be read still fails.
 */

/** x86-64's smallest page. */
const PAGE_BYTES = 4096;
/** The most pages fetched ahead (4 MB), well inside what the core lets a plugin read a second. */
const MAX_AHEAD = 1024;

/* A read that fails mid-frame (map change, process exiting) drops that poll, nothing more. */
export class ReadFailed extends Error {}

/** One session's pages: which ones the last sample needed is kept, never what they held. */
export class PagedMemory {
    private wanted: number[] = [];

    constructor(private readonly reader: Pick<GameMemory, 'read' | 'readMany'>) {}

    /**
     * Runs `walk` over memory read by the page, each page once: those the last walk needed all
     * together at the start, any other as the walk reaches it.
     */
    sample<T>(walk: (bytes: (addr: bigint, length: number) => Bytes) => T): T {
        const pages = new Map<number, Bytes>();
        const ahead = this.wanted.slice(0, MAX_AHEAD);
        /* one that is gone is left out: only a walk that needs it fails, below. A reader that can't
         * take many at once (sdk 0.29's could first) reads each as it is reached */
        this.reader.readMany?.(ahead.map(addressOf), PAGE_BYTES).forEach((page, i) => {
            const number = ahead[i];
            if (page && number !== undefined) pages.set(number, page);
        });
        const needed = new Set<number>();
        const pageAt = (number: number): Bytes => {
            needed.add(number);
            const held = pages.get(number);
            if (held) return held;
            const page = this.reader.read(addressOf(number), PAGE_BYTES);
            if (!page) throw new ReadFailed(`read the page at 0x${addressOf(number).toString(16)}`);
            pages.set(number, page);
            return page;
        };
        try {
            return walk((addr, length) => {
                guard(length <= PAGE_BYTES, () => `${length} bytes are more than a page`);
                const first = Number(addr / BigInt(PAGE_BYTES));
                const start = Number(addr % BigInt(PAGE_BYTES));
                const page = pageAt(first);
                if (start + length <= PAGE_BYTES) return page.subarray(start, start + length);
                /* it runs over onto the next page, which can lie anywhere in the PC's memory */
                const whole = new Uint8Array(length);
                whole.set(page.data.subarray(start));
                const rest = start + length - PAGE_BYTES;
                whole.set(pageAt(first + 1).data.subarray(0, rest), PAGE_BYTES - start);
                return new Bytes(whole);
            });
        } finally {
            this.wanted = [...needed];
        }
    }
}

const addressOf = (page: number): bigint => BigInt(page) * BigInt(PAGE_BYTES);
