import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/*
 * What stands between a stale golden and a release: `yarn golden` (scripts/golden.mjs) fails when
 * it can't run, and the pre-push hook tests only what is pushed. Real child processes; the
 * timeouts have room for a loaded machine, none is a budget.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const TIMEOUT_MS = 120_000;
/* git's own variables, which a hook sets, name the outer repo */
const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && !k.startsWith('VITEST')),
);

let dir = '';
beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'golden-guards-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('yarn golden', () => {
    it(
        'fails when the archive is not the one pinned, saying so, and runs no test',
        () => {
            fs.mkdirSync(path.join(dir, 'freedoom'));
            fs.writeFileSync(path.join(dir, 'freedoom/freedoom-0.13.0.zip'), 'cut short');
            const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/golden.mjs')], {
                cwd: dir,
                env,
                encoding: 'utf8',
            });
            expect(run.status).toBe(1);
            expect(run.stderr).toContain('Freedoom archive sha256 is');
            expect(run.stdout).toBe('');
        },
        TIMEOUT_MS,
    );

    it.each(['src/tools/freedoom.golden.test.ts', 'src/tools/names.freedoom.test.ts'])(
        '%s fails, not skips, when it was asked for and has no WAD',
        file => {
            const run = spawnSync(
                process.execPath,
                [path.join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', file],
                {
                    cwd: ROOT,
                    env: { ...env, FREEDOOM2_WAD: '', GAMESLATE_GOLDEN: '1' },
                    encoding: 'utf8',
                },
            );
            expect(run.status).toBe(1);
            expect(run.stdout + run.stderr).toContain('has the WAD `yarn golden` fetched');
        },
        TIMEOUT_MS,
    );
});

describe('the pre-push hook', () => {
    const git = (...args: string[]) => {
        const run = spawnSync('git', ['-C', dir, ...args], {
            env: {
                ...env,
                GIT_CONFIG_GLOBAL: '/dev/null',
                GIT_AUTHOR_NAME: 'a',
                GIT_AUTHOR_EMAIL: 'a@example.com',
                GIT_COMMITTER_NAME: 'a',
                GIT_COMMITTER_EMAIL: 'a@example.com',
            },
            encoding: 'utf8',
        });
        expect(run.status, run.stderr).toBe(0);
        return run.stdout.trim();
    };
    const write = (file: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), text);
    };
    const NONE = '0'.repeat(40);
    /* the hook as git runs it, with a `yarn` that only says it was called */
    const push = (...refs: [local: string, sha: string][]) =>
        spawnSync('sh', [path.join(ROOT, '.githooks/pre-push'), 'origin', 'url'], {
            cwd: dir,
            env: { ...env, PATH: `${path.join(dir, 'bin')}:${env.PATH ?? ''}` },
            input: refs.map(([local, sha]) => `${local} ${sha} ${local} ${NONE}\n`).join(''),
            encoding: 'utf8',
        });

    beforeEach(() => {
        git('init', '-q');
        expect(fs.realpathSync(git('rev-parse', '--show-toplevel'))).toBe(fs.realpathSync(dir));
        write('.gitignore', 'bin\n');
        write('src/golden.json', 'old');
        write('README.md', 'a');
        git('add', '.');
        git('commit', '-qm', 'one');
        write('bin/yarn', '#!/bin/sh\necho "ran $*"\n');
        fs.chmodSync(path.join(dir, 'bin/yarn'), 0o755);
    });

    it('runs the golden for HEAD, by its branch and by an annotated tag', () => {
        git('tag', '-a', 'v1', '-m', 'v1');
        const run = push(['refs/heads/main', git('rev-parse', 'HEAD')], ['v1', git('rev-parse', 'v1')]);
        expect([run.status, run.stdout]).toEqual([0, 'ran golden\n']);
    });

    it('refuses a commit or tag that is not HEAD, naming it', () => {
        git('tag', '-a', 'v1', '-m', 'v1');
        write('src/golden.json', 'new');
        git('commit', '-qam', 'two');
        const run = push(['refs/heads/main', git('rev-parse', 'HEAD')], ['v1', git('rev-parse', 'v1')]);
        expect([run.status, run.stdout]).toEqual([1, '']);
        expect(run.stderr).toContain('v1 is not the commit checked out here');
    });

    it.each(['src/golden.json', 'src/new.ts', 'package.json'])(
        'refuses while %s is not committed, naming it',
        file => {
            write(file, 'changed');
            const run = push(['refs/heads/main', git('rev-parse', 'HEAD')]);
            expect([run.status, run.stdout]).toEqual([1, '']);
            expect(run.stderr).toContain(file);
        },
    );

    it('leaves alone a change the golden does not read, and a push that only deletes', () => {
        write('README.md', 'b');
        expect(push(['refs/heads/main', git('rev-parse', 'HEAD')]).stdout).toBe('ran golden\n');
        write('src/golden.json', 'changed');
        const run = push(['(delete)', NONE]);
        expect([run.status, run.stdout, run.stderr]).toEqual([0, '', '']);
    });
});
