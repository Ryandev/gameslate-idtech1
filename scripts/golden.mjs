import { spawnSync } from 'node:child_process';
import path from 'node:path';

/*
 * `yarn golden`: the tests on Freedoom's WADs, with the archive fetched first; `--update` rewrites
 * the golden files instead. A fetch that fails stops it, and GAMESLATE_GOLDEN makes a test that
 * would skip for want of its WAD fail (src/tools/golden-run.ts). Why: as `FREEDOOM2_WAD=$(node
 * scripts/fetch-freedoom.mjs) vitest run …` a failed download left the variable empty, every test
 * skipped, and CI, the release and the pre-push hook read that as a pass (2026-12-23).
 */
const GOLDEN = 'src/tools/freedoom.golden.test.ts';
const NAMES = 'src/tools/names.freedoom.test.ts';
const MESH_SECRETS = 'src/tools/mesh-secrets.test.ts';
const ROUTE = 'src/tools/route.test.ts';
const PICKUPS = 'src/pickup-text.test.ts';
const SCREEN = 'src/tools/on-screen.test.ts';
const HERE = import.meta.dirname;

const run = (args, options) => {
    const { status, stdout, error } = spawnSync(process.execPath, args, {
        encoding: 'utf8',
        ...options,
    });
    if (error) throw error;
    /* null: it was killed by a signal */
    if (status !== 0) process.exit(status ?? 1);
    return stdout;
};

const update = process.argv.includes('--update');
const wad = run([path.join(HERE, 'fetch-freedoom.mjs')], {
    stdio: ['ignore', 'pipe', 'inherit'],
}).trim();
run(
    [
        path.join(HERE, '../node_modules/vitest/vitest.mjs'),
        'run',
        ...(update ? [GOLDEN] : [GOLDEN, NAMES, MESH_SECRETS, ROUTE, PICKUPS, SCREEN]),
    ],
    {
        stdio: 'inherit',
        env: {
            ...process.env,
            FREEDOOM2_WAD: wad,
            GAMESLATE_GOLDEN: '1',
            ...(update ? { UPDATE_GOLDEN: '1' } : {}),
        },
    },
);
