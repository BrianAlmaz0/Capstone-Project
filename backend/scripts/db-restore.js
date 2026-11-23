/*Puts selected collections back to what a db:backup saved.
  Usage: npm run db:restore -- <backupDir> --collections rooms,sections [--apply]
         npm run db:restore -- <backupDir> --all [--apply]

  Options:
    --collections a,b  the collections to restore (each must be in the backup)
    --all              every collection in the backup
    --apply            really write. Without it this is a dry run and nothing changes.
    --force-db         allow a backup made from a database with a different name

  Restoring a collection also DISCARDS every write made to it since the backup. That is why
  --collections exists: roll back only rooms and sections, and leave users and checkins alone.

  With --apply, each collection is emptied and refilled in one transaction, then any index from
  the backup that is missing is recreated. A collection that is in the database but not in the
  backup is left alone unless you list it (then it is emptied).
*/

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MongoClient, BSON } from 'mongodb';
import { dataFileName, indexFileName } from './db-backup.js';

const { EJSON } = BSON;

export function parseRestoreArgs(argv) {
  const opts = { dir: null, collections: [], all: false, apply: false, forceDb: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--all') opts.all = true;
    else if (arg === '--apply') opts.apply = true;
    else if (arg === '--force-db') opts.forceDb = true;
    else if (arg === '--collections') {
      const value = argv[++i];
      if (!value) throw new Error('--collections needs a comma-separated list');
      opts.collections = value.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (opts.dir === null) opts.dir = arg;
    else throw new Error(`Unexpected argument: ${arg}`);
  }
  if (!opts.dir) throw new Error('Give the backup folder');
  if (opts.all && opts.collections.length > 0) {
    throw new Error('Use --all or --collections, not both');
  }
  if (!opts.all && opts.collections.length === 0) {
    throw new Error('Choose --collections a,b or --all');
  }
  return opts;
}

// Throws unless the manifest is usable for this database
export function validateManifest(manifest, dbName, forceDb = false) {
  if (!manifest || typeof manifest !== 'object') throw new Error('The manifest is missing');
  const cols = manifest.collections;
  if (typeof manifest.dbName !== 'string' || !cols || typeof cols !== 'object') {
    throw new Error('The manifest is not valid');
  }
  for (const count of Object.values(cols)) {
    if (!Number.isInteger(count) || count < 0) throw new Error('The manifest is not valid');
  }
  if (manifest.dbName !== dbName && !forceDb) {
    throw new Error(
      `The backup is of "${manifest.dbName}" but you are connected to "${dbName}". ` +
        'Use --force-db to restore anyway.',
    );
  }
}

// Which collections to restore, in the order given. Throws on one the backup does not have.
export function selectCollections(manifest, opts) {
  if (opts.all) return Object.keys(manifest.collections);
  const missing = opts.collections.filter((c) => !(c in manifest.collections));
  if (missing.length > 0) {
    throw new Error(`Not in the backup: ${missing.join(', ')}`);
  }
  return [...new Set(opts.collections)];
}

// The dry-run plan: one entry per collection. currentCounts is { name: count }.
export function planRestore(manifest, names, currentCounts) {
  return names.map((name) => ({
    name,
    current: currentCounts[name] ?? 0,
    existsNow: name in currentCounts,
    backup: manifest.collections[name],
  }));
}

export function describePlan(plan) {
  return plan.map((p) =>
    `  ${p.name}: now ${p.current}, backup ${p.backup}. --apply would delete ${p.current} ` +
    `and insert ${p.backup}.` +
    (p.backup === 0 ? ' (The backup copy is empty: it will be emptied.)' : ''),
  );
}

// Index specs from the backup whose name is not in the database yet (never _id_)
export function missingIndexes(backupIndexes, currentIndexes) {
  const have = new Set(currentIndexes.map((i) => i.name));
  return backupIndexes.filter((i) => i.name !== '_id_' && !have.has(i.name));
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function readManifest(dir) {
  try {
    return readJson(path.join(dir, 'manifest.json'));
  } catch {
    throw new Error(`No readable manifest.json in ${dir}`);
  }
}

async function currentCountsOf(db, names) {
  const list = await db.listCollections({}, { nameOnly: true }).toArray();
  const have = new Set(list.map((c) => c.name));
  const counts = {};
  for (const name of names) {
    if (have.has(name)) counts[name] = await db.collection(name).countDocuments({});
  }
  return counts;
}

async function restoreOne(client, db, dir, name) {
  const docs = EJSON.parse(readFileSync(path.join(dir, dataFileName(name)), 'utf8'));
  const col = db.collection(name);
  const exists = (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
  if (!exists) await db.createCollection(name);

  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      await col.deleteMany({}, { session });
      if (docs.length > 0) await col.insertMany(docs, { session });
    });
  } finally {
    await session.endSession();
  }

  // Indexes are recreated outside the transaction
  const backupIndexes = readJson(path.join(dir, indexFileName(name)));
  const todo = missingIndexes(backupIndexes, await col.listIndexes().toArray());
  for (const { key, v, ns, ...options } of todo) {
    await col.createIndex(key, options);
  }
  return { docs: docs.length, indexes: todo.map((i) => i.name) };
}

async function main() {
  const opts = parseRestoreArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  const dir = path.resolve(opts.dir);
  const manifest = readManifest(dir);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  try {
    const db = client.db();
    validateManifest(manifest, db.databaseName, opts.forceDb);
    const names = selectCollections(manifest, opts);
    const plan = planRestore(manifest, names, await currentCountsOf(db, names));

    console.log(`Backup of "${manifest.dbName}" from ${manifest.createdAt}`);
    console.log(`Connected to "${db.databaseName}"`);
    if (!opts.apply) {
      console.log('Dry run, nothing will be written:');
      for (const line of describePlan(plan)) console.log(line);
      console.log('Run again with --apply to restore.');
      return;
    }

    let failed = false;
    for (const p of plan) {
      const { docs, indexes } = await restoreOne(client, db, dir, p.name);
      const after = await db.collection(p.name).countDocuments({});
      const ok = after === p.backup && docs === p.backup;
      if (!ok) failed = true;
      console.log(
        `${ok ? 'OK ' : 'BAD'} ${p.name}: ${p.current} -> ${after} (backup ${p.backup})` +
          (indexes.length ? `, recreated indexes: ${indexes.join(', ')}` : ''),
      );
    }
    if (failed) {
      console.error('Verification FAILED: some counts do not match the backup.');
      process.exitCode = 1;
    }
  } finally {
    await client.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (err) {
    console.error(`db:restore failed: ${err.message}`);
    process.exitCode = 1;
  }
}
