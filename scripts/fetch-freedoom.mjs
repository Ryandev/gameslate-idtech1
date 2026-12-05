import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/*
 * Downloads Freedoom 0.13.0 (BSD licence) from its GitHub release into ./freedoom/, checks the
 * archive's sha256, and unpacks freedoom2.wad. Prints the WAD's path.
 */
const URL = 'https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip';
const SHA256 = '3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59';
const dir = path.resolve('freedoom');
const zip = path.join(dir, 'freedoom-0.13.0.zip');
const wad = path.join(dir, 'freedoom-0.13.0', 'freedoom2.wad');

fs.mkdirSync(dir, { recursive: true });
if (!fs.existsSync(zip)) {
    const response = await fetch(URL);
    if (!response.ok) throw new Error(`Freedoom download: HTTP ${response.status}`);
    fs.writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
}
const actual = createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
if (actual !== SHA256) throw new Error(`Freedoom archive sha256 is ${actual}, expected ${SHA256}`);
if (!fs.existsSync(wad)) execFileSync('unzip', ['-o', '-q', zip, '-d', dir]);
console.log(wad);
