/*Saves a copy of every collection in the database to a folder outside the repo.
  Usage: npm run db:backup [-- --out <dir>]

  What it does:
   1. Writes each collection as Extended JSON (<name>.json), so ObjectIds and Dates come back
      exactly, plus its index list (<name>.indexes.json) and a manifest.json.
   2. Reads every file back and checks the document counts against the manifest.

  Backups go to ~/hssf-db-backups/<db>-<time>/ by default. They contain emails and password
  hashes: never commit or share them. Restore with npm run db:restore.
*/

import { mkdirSync, readFileSync, writeFileSync, realpathSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MongoClient, BSON } from 'mongodb';

const { EJSON } = BSON;

// The repo root: backups are never written inside it
const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

// Collection names can hold odd characters, so file names are encoded
export function dataFileName(name) {
  return `${encodeURIComponent(name)}.json`;
}

export function indexFileName(name) {
  return `${encodeURIComponent(name)}.indexes.json`;
}

// Filesystem-safe timestamp, like 2026-11-22T14-05-09Z
export function timestamp(date = new Date()) {
  return date.toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
}

export function parseBackupArgs(argv) {
  let out = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') {
      out = argv[++i];
      if (!out) throw new Error('--out needs a folder');
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return { out };
}

// True if the folder is the repo or inside it. Follows links in the part that exists.
export function isInsideRepo(dir, repoRoot = REPO_ROOT) {
  let probe = path.resolve(dir);
  const rest = [];
  while (!existsSync(probe) && path.dirname(probe) !== probe) {
    rest.unshift(path.basename(probe));
    probe = path.dirname(probe);
  }
  const full = path.join(realpathSync(probe), ...rest);
  const root = realpathSync(repoRoot);
  const rel = path.relative(root, full);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function defaultBackupDir(dbName, now = new Date(), home = homedir()) {
  return path.join(home, 'hssf-db-backups', `${dbName}-${timestamp(now)}`);
}

// The host name only, never the credentials
export function hostOf(uri) {
  const rest = uri.replace(/^[a-z+]+:\/\//i, '');
  const hosts = rest.slice(rest.lastIndexOf('@') + 1).split(/[/?]/)[0];
  return hosts.split(',').map((h) => h.replace(/:\d+$/, '')).join(',');
}

export function buildManifest({ dbName, host, createdAt, counts }) {
  return { dbName, host, createdAt: createdAt.toISOString(), collections: counts };
}

async function main() {
  const { out } = parseBackupArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  try {
    const db = client.db();
    const now = new Date();
    const dir = path.resolve(out ?? defaultBackupDir(db.databaseName, now));
    if (isInsideRepo(dir)) {
      throw new Error(`Refusing to write the backup inside the repo: ${dir}`);
    }
    mkdirSync(dir, { recursive: true, mode: 0o700 });

    const infos = await db.listCollections({ type: 'collection' }).toArray();
    const counts = {};
    for (const { name } of infos) {
      const col = db.collection(name);
      const docs = await col.find({}).toArray();
      const indexes = await col.listIndexes().toArray();
      writeFileSync(path.join(dir, dataFileName(name)), EJSON.stringify(docs, { relaxed: false }),
        { mode: 0o600 });
      writeFileSync(path.join(dir, indexFileName(name)), JSON.stringify(indexes, null, 2),
        { mode: 0o600 });
      counts[name] = docs.length;
    }
    const manifest = buildManifest({
      dbName: db.databaseName, host: hostOf(uri), createdAt: now, counts,
    });
    writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2),
      { mode: 0o600 });

    // Read everything back and compare with the manifest
    const bad = [];
    for (const [name, count] of Object.entries(counts)) {
      const back = EJSON.parse(readFileSync(path.join(dir, dataFileName(name)), 'utf8'));
      if (!Array.isArray(back) || back.length !== count) bad.push(name);
    }
    console.log(`Backup of "${manifest.dbName}" saved to ${dir}`);
    for (const [name, count] of Object.entries(counts)) console.log(`  ${name}: ${count}`);
    if (bad.length > 0) {
      console.error(`Verification FAILED for: ${bad.join(', ')}`);
      process.exitCode = 1;
    } else {
      console.log('Verified: every file matches the manifest.');
    }
  } finally {
    await client.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (err) {
    console.error(`db:backup failed: ${err.message}`);
    process.exitCode = 1;
  }
}
