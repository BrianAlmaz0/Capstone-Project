import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { engine } from '../routes/availability.js';
import plannedSessionsRouter from '../routes/planned-sessions.js';
import { plannedSessionWindow } from '../services/planned-sessions.js';

// Finds a room/date/time that is free and at least 15 minutes long within the next week.
function findPlannableSlot() {
  const now = new Date();
  for (let offset = 1; offset <= 6; offset += 1) {
    const when = new Date(now.getTime() + offset * 86_400_000);
    const date = when.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const zone = { timeZone: 'America/New_York' };
    const day = when.toLocaleDateString('en-US', { ...zone, weekday: 'long' });
    for (const time of ['10:00', '12:00', '14:00', '16:00']) {
      for (const room of engine.findAvailableRooms({ day, time }).slice(0, 5)) {
        const window = plannedSessionWindow(engine, room.roomId, { date, time }, now);
        if (window.maxMinutes >= 15) return { roomId: room.roomId, date, time };
      }
    }
  }
  return null;
}

// raceResults are the plans the post-insert query "finds".
function raceHarness(insertedId, raceResults) {
  const calls = { deleted: [], raceFilters: [] };
  const collection = {
    async countDocuments() { return 0; },
    async findOne() { return null; },
    async insertOne() { return { insertedId }; },
    find(filter) {
      calls.raceFilters.push(filter);
      return { toArray: async () => raceResults };
    },
    async deleteOne(filter) { calls.deleted.push(filter); return { deletedCount: 1 }; },
  };
  const router = plannedSessionsRouter({ collection: () => collection });
  async function post(body) {
    const layer = router.stack.find(
      item => item.route?.path === '/mine' && item.route.methods.post,
    );
    const res = { statusCode: 200, body: null,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.body = value; return this; } };
    const req = { body, user: { userId: 'alice' } };
    await layer.route.stack.at(-1).handle(req, res, error => { throw error; });
    return res;
  }
  return { post, calls };
}

const slot = findPlannableSlot();
const body = { ...slot, durationMinutes: 15 };
const older = new ObjectId('000000000000000000000001');
const newer = new ObjectId('ffffffffffffffffffffffff');
const mine = new ObjectId('800000000000000000000000');

test('deletes the new plan and answers 409 when an older overlapping plan exists', async () => {
  const { post, calls } = raceHarness(mine, [{ _id: older }]);
  const res = await post(body);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'OVERLAPPING_PLAN');
  assert.deepEqual(calls.deleted, [{ _id: mine }]);
  assert.deepEqual(calls.raceFilters[0]._id, { $ne: mine });
});

test('keeps the new plan when the only overlapping plan is newer', async () => {
  const { post, calls } = raceHarness(mine, [{ _id: newer }]);
  const res = await post(body);
  assert.equal(res.statusCode, 201);
  assert.equal(calls.deleted.length, 0);
});

test('keeps the new plan when no other plan overlaps', async () => {
  const { post, calls } = raceHarness(mine, []);
  const res = await post(body);
  assert.equal(res.statusCode, 201);
  assert.equal(calls.deleted.length, 0);
});
