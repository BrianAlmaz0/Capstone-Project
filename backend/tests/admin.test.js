import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ObjectId } from 'mongodb';
import adminRouter from '../routes/admin.js';
import { engine } from '../routes/availability.js';
import { newYorkParts } from '../services/new-york-time.js';
import { PAGE_SIZE, parseHistoryQuery, roomCheckinHistory } from '../services/checkin-history.js';

const NOW = new Date('2026-10-18T16:00:00Z');

function roomId() {
  const parts = newYorkParts(NOW);
  const time = `${parts.hour}:${parts.minute}`;
  const rooms = engine.findAvailableRooms({ date: `${parts.year}-${parts.month}-${parts.day}`, time });
  assert.ok(rooms.length > 0, 'the dataset has no free room on Sunday noon');
  return rooms[0].roomId;
}

const alice = new ObjectId();
const bob = new ObjectId();
const gone = new ObjectId();

// Stand-in collections that apply the sort, skip and limit the service asks for
function fakeDb({ logs = [], users = [] } = {}) {
  const calls = { logFilters: [], userQueries: [] };
  const collections = {
    checkinLog: {
      find(filter) {
        calls.logFilters.push(filter);
        let rows = logs.filter(row => row.roomId === filter.roomId);
        const range = filter.startedAt;
        if (range?.$gte) rows = rows.filter(row => row.startedAt >= range.$gte);
        if (range?.$lt) rows = rows.filter(row => row.startedAt < range.$lt);
        const cursor = {
          sort() { rows = [...rows].sort((a, b) => b.startedAt - a.startedAt); return cursor; },
          skip(n) { rows = rows.slice(n); return cursor; },
          limit(n) { rows = rows.slice(0, n); return cursor; },
          async toArray() { return rows; },
        };
        return cursor;
      },
    },
    users: {
      find(filter, options) {
        calls.userQueries.push({ filter, options });
        const wanted = new Set(filter._id.$in.map(String));
        const found = users.filter(user => wanted.has(String(user._id)));
        return { async toArray() { return found; } };
      },
    },
  };
  return { collection: name => collections[name], calls };
}

const users = [
  { _id: alice, name: 'Alice Smith', email: 'alice@myhunter.cuny.edu', password: 'secret' },
  { _id: bob, name: 'Bob Jones', email: 'bob@myhunter.cuny.edu' },
];
const hour = 3600000;
function row(room, userId, minutesAgo, extra = {}) {
  const startedAt = new Date(NOW.getTime() - minutesAgo * 60000);
  return {
    _id: new ObjectId(), userId, roomId: room, startedAt,
    endsAt: new Date(startedAt.getTime() + hour), leftEarlyAt: null, ...extra,
  };
}

async function history(db, params) {
  mock.timers.enable({ apis: ['Date'], now: NOW });
  try { return await roomCheckinHistory(db, params); } finally { mock.timers.reset(); }
}

test('names and emails come through, newest first, with no user id', async () => {
  const room = roomId();
  const logs = [
    row(room, String(alice), 90),
    row(room, String(bob), 10),
    row('other', String(bob), 5),
  ];
  const db = fakeDb({ logs, users });
  const out = await history(db, { roomId: room });
  assert.equal(out.roomId, room);
  assert.equal(out.hasMore, false);
  assert.deepEqual(out.items.map(item => item.student.name), ['Bob Jones', 'Alice Smith']);
  assert.deepEqual(out.items[1].student, { name: 'Alice Smith', email: 'alice@myhunter.cuny.edu' });
  assert.equal(out.items[0].deleted, false);
  const text = JSON.stringify(out);
  assert.ok(!text.includes('userId') && !text.includes(String(alice)) && !text.includes('secret'));
  assert.deepEqual(db.calls.userQueries[0].options, { projection: { name: 1, email: 1 } });
});

test('users are fetched in one query for the whole page', async () => {
  const room = roomId();
  const logs = [
    row(room, String(alice), 5),
    row(room, String(alice), 50),
    row(room, String(bob), 9),
  ];
  const db = fakeDb({ logs, users });
  await history(db, { roomId: room });
  assert.equal(db.calls.userQueries.length, 1);
  assert.equal(db.calls.userQueries[0].filter._id.$in.length, 2);
});

test('deleted students have no student, whether anonymized or missing', async () => {
  const room = roomId();
  const anon = 'deleted-0123456789abcdef';
  const logs = [row(room, anon, 5), row(room, String(gone), 10), row(room, String(alice), 20)];
  const out = await history(fakeDb({ logs, users }), { roomId: room });
  assert.deepEqual(out.items.map(item => item.deleted), [true, true, false]);
  assert.equal(out.items[0].student, null);
  assert.equal(out.items[1].student, null);
  assert.ok(!JSON.stringify(out).includes(anon));
});

test('only anonymized rows means no user query at all', async () => {
  const room = roomId();
  const db = fakeDb({ logs: [row(room, 'deleted-0123456789abcdef', 5)], users });
  await history(db, { roomId: room });
  assert.equal(db.calls.userQueries.length, 0);
});

test('active is true only for a live stay that was not left early', async () => {
  const room = roomId();
  const left = new Date(NOW.getTime() - 5 * 60000);
  const logs = [
    row(room, String(alice), 10),
    row(room, String(alice), 20, { leftEarlyAt: left, endsAt: left }),
    row(room, String(alice), 300),
  ];
  const out = await history(fakeDb({ logs, users }), { roomId: room });
  assert.deepEqual(out.items.map(item => item.active), [true, false, false]);
  assert.equal(out.items[1].leftEarlyAt.getTime(), left.getTime());
  assert.equal(out.items[0].leftEarlyAt, null);
});

test('pages hold 50 rows and say whether there are more', async () => {
  const room = roomId();
  const logs = Array.from({ length: PAGE_SIZE + 5 }, (_, i) => row(room, String(alice), i + 1));
  const db = fakeDb({ logs, users });
  const first = await history(db, { roomId: room });
  assert.equal(first.items.length, PAGE_SIZE);
  assert.equal(first.hasMore, true);
  const second = await history(db, { roomId: room, offset: PAGE_SIZE });
  assert.equal(second.items.length, 5);
  assert.equal(second.hasMore, false);
  const exact = await history(fakeDb({ logs: logs.slice(0, PAGE_SIZE), users }), { roomId: room });
  assert.equal(exact.hasMore, false);
});

test('from is inclusive and to is exclusive', async () => {
  const room = roomId();
  const logs = [10, 60, 120].map(minutes => row(room, String(alice), minutes));
  const db = fakeDb({ logs, users });
  const from = logs[1].startedAt;
  const to = logs[0].startedAt;
  const out = await history(db, { roomId: room, from, to });
  assert.deepEqual(out.items.map(item => item.id), [String(logs[1]._id)]);
});

test('query validation: dates and offset', () => {
  assert.deepEqual(parseHistoryQuery({}), { from: null, to: null, offset: 0 });
  const ok = parseHistoryQuery({ from: '2026-10-01', to: '2026-10-02T00:00:00Z', offset: '10000' });
  // A plain date is New York midnight: EDT in October, EST in December
  assert.equal(ok.from.toISOString(), '2026-10-01T04:00:00.000Z');
  assert.equal(ok.to.toISOString(), '2026-10-02T00:00:00.000Z');
  assert.equal(parseHistoryQuery({ from: '2026-12-01' }).from.toISOString(),
    '2026-12-01T05:00:00.000Z');
  assert.equal(ok.offset, 10000);
  for (const bad of [
    { from: 'nope' }, { to: '2026-13-45' }, { from: '' }, { from: '5' },
    { from: ['2026-10-01'] }, { offset: '-1' }, { offset: '1.5' }, { offset: 'x' },
    { offset: '10001' }, { offset: ['1', '2'] },
  ]) {
    assert.ok(parseHistoryQuery(bad).error, `expected an error for ${JSON.stringify(bad)}`);
  }
});

function call(router, req) {
  const layer = router.stack.find(item => item.route?.path === '/rooms/:roomId/checkins');
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return layer.route.stack.at(-1).handle({ query: {}, ...req }, res, (e) => { throw e; })
    .then(() => res);
}

test('the route answers 400 for bad filters and 404 for an unknown room', async () => {
  const room = roomId();
  const router = adminRouter(fakeDb({ logs: [row(room, String(alice), 5)], users }));
  for (const query of [{ from: 'bad' }, { to: 'bad' }, { offset: '-1' }, { offset: '10001' }]) {
    const res = await call(router, { params: { roomId: room }, query });
    assert.equal(res.code, 400, JSON.stringify(query));
  }
  const missing = await call(router, { params: { roomId: 'no-such-room' } });
  assert.equal(missing.code, 404);
  const ok = await call(router, { params: { roomId: ` ${room} ` } });
  assert.equal(ok.code, 200);
  assert.equal(ok.body.roomId, room);
  assert.equal(ok.body.items.length, 1);
});

test('the router includes room history and none of its paths takes a user id', () => {
  const router = adminRouter(fakeDb());
  const routes = router.stack.filter(layer => layer.route).map(layer => ({
    path: layer.route.path,
    methods: Object.keys(layer.route.methods),
  }));
  assert.ok(routes.some(route => route.path === '/rooms/:roomId/checkins'
    && route.methods.includes('get')));
  assert.ok(routes.every(route => !String(route.path).includes(':userId')));
});

test('server.js mounts the database-backed admin router', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(source, /app\.use\('\/api\/admin', adminRouter\(db\)\);/);
  const routerSource = readFileSync(new URL('../routes/admin.js', import.meta.url), 'utf8');
  assert.match(routerSource, /router\.use\(requireAdmin\(users\)\);/);
});
