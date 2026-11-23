// Compares data/ with the committed version and prints a summary for a pull request.
// Usage: npm run check:refresh [-- --base <git ref>] [--base-dir <dir>] [--out <file>]
// The base is HEAD by default. Exits 1 if the safety check fails.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRefresh } from '../lib/refresh-check.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const FILES = {
  sections: 'hunter-all-subjects-schedule.json',
  rooms: 'hunter-room-inventory.json',
  summary: 'scrape-summary.json',
};

const options = parseArguments(process.argv.slice(2));

const after = loadFrom((name) => readFileSync(path.join(DATA_DIR, name), 'utf8'));
const before = options.baseDir
  ? loadFrom((name) => {
    const file = path.join(options.baseDir, name);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  })
  : loadFrom((name) => gitShow(options.base, name));

const result = checkRefresh({ before, after });
process.stdout.write(result.summary);
if (options.out) writeFileSync(options.out, result.summary, 'utf8');
if (!result.ok) process.exitCode = 1;

function loadFrom(read) {
  const text = Object.fromEntries(Object.entries(FILES).map(([key, name]) => [key, read(name)]));
  // A missing or old-format committed summary means there is nothing to compare with.
  if (Object.values(text).some((value) => value === null)) return null;
  const data = Object.fromEntries(Object.entries(text).map(([k, v]) => [k, JSON.parse(v)]));
  return data.summary?.terms ? data : null;
}

function gitShow(ref, name) {
  try {
    return execFileSync('git', ['show', `${ref}:./data/${name}`], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

function parseArguments(values) {
  const parsed = { base: 'HEAD', baseDir: null, out: null };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    const next = values[index + 1];
    if (!['--base', '--base-dir', '--out'].includes(value) || !next) {
      throw new Error(`Unknown or incomplete argument: ${value}`);
    }
    if (value === '--base') parsed.base = next;
    if (value === '--base-dir') parsed.baseDir = path.resolve(next);
    if (value === '--out') parsed.out = path.resolve(next);
    index += 1;
  }
  return parsed;
}
