import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  buildManifest, dataFileName, defaultBackupDir, hostOf, isInsideRepo, parseBackupArgs, timestamp,
} from '../scripts/db-backup.js';
import {
  describePlan, missingIndexes, parseRestoreArgs, planRestore, selectCollections, validateManifest,
} from '../scripts/db-restore.js';

// Nothing here touches a database.

const manifest = {
  dbName: 'hunter', host: 'h', createdAt: 'x', collections: { rooms: 3, users: 0 },
};

test('parseBackupArgs reads --out and rejects the rest', () => {
  assert.deepEqual(parseBackupArgs([]), { out: null });
  assert.deepEqual(parseBackupArgs(['--out', '/x']), { out: '/x' });
  assert.throws(() => parseBackupArgs(['--out']));
  assert.throws(() => parseBackupArgs(['--bogus']));
});

test('timestamp and default folder are filesystem safe and outside the repo', () => {
  const d = new Date('2026-11-22T14:05:09.123Z');
  assert.equal(timestamp(d), '2026-11-22T14-05-09Z');
  assert.equal(defaultBackupDir('hunter', d, '/home/u'),
    '/home/u/hssf-db-backups/hunter-2026-11-22T14-05-09Z');
});

test('hostOf never returns credentials', () => {
  assert.equal(hostOf('mongodb+srv://user:p%40ss@cluster0.abc.mongodb.net/db?x=1'),
    'cluster0.abc.mongodb.net');
  assert.equal(hostOf('mongodb://127.0.0.1:27099/db?replicaSet=rs0'), '127.0.0.1');
  assert.equal(hostOf('mongodb://u:p@a:1,b:2/db'), 'a,b');
});

test('isInsideRepo catches the repo, its subfolders and links into it', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'repo-'));
  const outside = mkdtempSync(path.join(tmpdir(), 'out-'));
  mkdirSync(path.join(root, 'sub'));
  symlinkSync(root, path.join(outside, 'link'));
  assert.equal(isInsideRepo(root, root), true);
  assert.equal(isInsideRepo(path.join(root, 'sub'), root), true);
  assert.equal(isInsideRepo(path.join(root, 'new', 'deeper'), root), true);
  assert.equal(isInsideRepo(path.join(outside, 'link', 'x'), root), true);
  assert.equal(isInsideRepo(path.join(outside, 'fine'), root), false);
});

test('buildManifest and dataFileName', () => {
  const m = buildManifest({ dbName: 'd', host: 'h', createdAt: new Date(0), counts: { a: 1 } });
  assert.deepEqual(m, { dbName: 'd', host: 'h', createdAt: '1970-01-01T00:00:00.000Z',
    collections: { a: 1 } });
  assert.equal(dataFileName('a/b.c'), 'a%2Fb.c.json');
});

test('parseRestoreArgs', () => {
  assert.deepEqual(parseRestoreArgs(['/b', '--collections', 'rooms, sections', '--apply']),
    { dir: '/b', collections: ['rooms', 'sections'], all: false, apply: true, forceDb: false });
  assert.equal(parseRestoreArgs(['/b', '--all', '--force-db']).forceDb, true);
  assert.throws(() => parseRestoreArgs(['--all']), /folder/);
  assert.throws(() => parseRestoreArgs(['/b']), /--collections/);
  assert.throws(() => parseRestoreArgs(['/b', '--all', '--collections', 'a']), /not both/);
  assert.throws(() => parseRestoreArgs(['/b', '--all', '--nope']), /Unknown/);
  assert.throws(() => parseRestoreArgs(['/b', '/c', '--all']), /Unexpected/);
  assert.throws(() => parseRestoreArgs(['/b', '--collections']));
});

test('validateManifest refuses a missing, bad or other-database manifest', () => {
  assert.doesNotThrow(() => validateManifest(manifest, 'hunter'));
  assert.throws(() => validateManifest(undefined, 'hunter'), /missing/);
  assert.throws(() => validateManifest({ dbName: 'x' }, 'x'), /not valid/);
  assert.throws(() => validateManifest({ dbName: 'x', collections: { a: -1 } }, 'x'), /not valid/);
  assert.throws(() => validateManifest(manifest, 'other'), /--force-db/);
  assert.doesNotThrow(() => validateManifest(manifest, 'other', true));
});

test('selectCollections', () => {
  assert.deepEqual(selectCollections(manifest, { all: true, collections: [] }), ['rooms', 'users']);
  assert.deepEqual(selectCollections(manifest, { all: false, collections: ['users', 'users'] }),
    ['users']);
  assert.throws(() => selectCollections(manifest, { all: false, collections: ['nope'] }), /nope/);
});

test('planRestore and describePlan', () => {
  const plan = planRestore(manifest, ['rooms', 'users'], { rooms: 5 });
  assert.deepEqual(plan, [
    { name: 'rooms', current: 5, existsNow: true, backup: 3 },
    { name: 'users', current: 0, existsNow: false, backup: 0 },
  ]);
  const lines = describePlan(plan);
  assert.match(lines[0], /rooms: now 5, backup 3.*delete 5 and insert 3/);
  assert.match(lines[1], /emptied/);
});

test('missingIndexes skips _id_ and indexes that already exist', () => {
  const backup = [{ name: '_id_' }, { name: 'a_1' }, { name: 'b_1' }];
  assert.deepEqual(missingIndexes(backup, [{ name: '_id_' }, { name: 'a_1' }]), [{ name: 'b_1' }]);
});
