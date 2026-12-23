import { expect, it } from 'vitest';

/** For a test file that skips without a WAD: under `yarn golden`, which fetches it, that fails. */
export function failWithoutWadUnderGolden(wad: string | undefined): void {
    it.runIf(process.env.GAMESLATE_GOLDEN)('has the WAD `yarn golden` fetched', () => {
        expect(wad, 'FREEDOOM2_WAD').toBeTruthy();
    });
}
