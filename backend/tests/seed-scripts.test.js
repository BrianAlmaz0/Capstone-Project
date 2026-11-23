import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRooms, handleOldFormatRooms, saveRooms, toRoom } from '../scripts/seed-rooms.js';
import {
  addRoomIds, buildSectionsByTerm, saveAllTerms, saveSections, toSection,
} from '../scripts/seed-sections.js';

// Stand-in collections: nothing here touches a database.

const FALL = '2026 Fall Term';
const SPRING = '2027 Spring Term';

function roomRecord(room, building, floor, extra = {}) {
  return {
    room,
    building,
    floor,
    normalizedRoomName: room.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    firstSeenTerm: FALL,
    lastSeenTerm: FALL,
    ...extra,
  };
}

// A rooms collection that keeps documents by _id and has no deleteMany: if the seed tried to
// delete anything the test would fail.
function fakeRoomsCollection(initial = []) {
  const docs = new Map(initial.map((doc) => [doc._id, doc]));
  const calls = [];
  return {
    docs,
    calls,
    async bulkWrite(writes) {
      calls.push(writes);
      let upsertedCount = 0;
      let modifiedCount = 0;
      for (const { replaceOne } of writes) {
        if (docs.has(replaceOne.filter._id)) modifiedCount += 1; else upsertedCount += 1;
        docs.set(replaceOne.filter._id, replaceOne.replacement);
      }
      return { upsertedCount, modifiedCount };
    },
    find() {
      return { async toArray() { return [...docs.values()].filter((doc) => !('room' in doc)); } };
    },
    async deleteMany() { throw new Error('rooms must never be deleted by a refresh'); },
  };
}

test('toRoom maps the first and last seen terms and drops sourceTerm', () => {
  const updatedAt = new Date('2026-12-01T00:00:00Z');
  const doc = toRoom(roomRecord('West Bldg W101', 'West Building', 1, { lastSeenTerm: SPRING }),
    updatedAt);
  assert.deepEqual(doc, {
    _id: 'west-bldg-w101',
    room: 'West Bldg W101',
    building: 'West Building',
    roomNumber: 'W101',
    floor: '1',
    firstSeenTerm: FALL,
    lastSeenTerm: SPRING,
    updatedAt,
  });
  assert.equal('sourceTerm' in doc, false);
});

test('toRoom rejects missing terms, unknown buildings and bad floors', () => {
  const at = new Date();
  assert.throws(() => toRoom({ ...roomRecord('West Bldg W1', 'West Building', 1),
    firstSeenTerm: undefined }, at), /Missing firstSeenTerm/);
  assert.throws(() => toRoom({ ...roomRecord('West Bldg W1', 'West Building', 1),
    lastSeenTerm: '' }, at), /Missing lastSeenTerm/);
  assert.throws(() => toRoom(roomRecord('Mars Bldg 1', 'Mars', 1), at), /Unknown building/);
  assert.throws(() => toRoom(roomRecord('West Bldg W1', 'West Building', ''), at), /Bad floor/);
});

test('buildRooms rejects two rooms with the same id', () => {
  const records = [roomRecord('West Bldg W101', 'West Building', 1),
    roomRecord('West Bldg W101', 'West Building', 1)];
  assert.throws(() => buildRooms(records, new Date()), /share the same normalizedRoomName/);
});

test('seed:rooms adds and updates rooms and never deletes the ones missing from the file', async () => {
  const keep = { _id: 'baker-btb101', room: 'Baker BTB101', building: 'Baker Building',
    floor: '1', firstSeenTerm: FALL, lastSeenTerm: FALL };
  const collection = fakeRoomsCollection([keep, { _id: 'west-bldg-w101', room: 'West Bldg W101' }]);
  const rooms = buildRooms([
    roomRecord('West Bldg W101', 'West Building', 1, { lastSeenTerm: SPRING }),
    roomRecord('West Bldg W102', 'West Building', 1),
  ], new Date());

  const counts = await saveRooms(collection, rooms);
  assert.deepEqual(counts, { added: 1, updated: 1 });
  assert.equal(collection.docs.size, 3);
  assert.deepEqual(collection.docs.get('baker-btb101'), keep);
  assert.equal(collection.docs.get('west-bldg-w101').lastSeenTerm, SPRING);
  assert.equal(collection.calls.length, 1);
  assert.equal(collection.calls[0].every((write) => write.replaceOne.upsert), true);
});

test('seed:rooms run twice changes nothing the second time', async () => {
  const collection = fakeRoomsCollection();
  const rooms = buildRooms([roomRecord('West Bldg W101', 'West Building', 1)], new Date());
  assert.deepEqual(await saveRooms(collection, rooms), { added: 1, updated: 0 });
  // The fake counts a replace of an existing id as modified; nothing is added or removed.
  const second = await saveRooms(collection, rooms);
  assert.equal(second.added, 0);
  assert.equal(collection.docs.size, 1);
});

test('old-format rooms still stop the seed unless the flag is passed', async () => {
  const old = { _id: 'x', name: 'Old Room', building: 'West', floor: 1 };
  const collection = fakeRoomsCollection([old]);
  const previous = process.exitCode;
  const errors = console.error;
  console.error = () => {};
  try {
    assert.equal(await handleOldFormatRooms(collection, false), false);
    process.exitCode = previous;
  } finally {
    console.error = errors;
  }
  const withDelete = {
    ...collection,
    find: () => ({ async toArray() { return [old]; } }),
    deleteMany: async () => ({ deletedCount: 1 }),
  };
  const log = console.log;
  console.log = () => {};
  try {
    assert.equal(await handleOldFormatRooms(withDelete, true), true);
  } finally {
    console.log = log;
  }
});

// Sections ------------------------------------------------------------------------------

function record(term, classNumber, room, meetingDates) {
  return {
    term,
    subjectCode: 'TEST',
    subjectName: 'Test Subject',
    classNumber,
    section: '01-LEC Regular',
    courseTopic: 'Topic',
    instructionMode: 'In Person',
    instructor: ['Test Instructor'],
    meetingDates,
    daysAndTimes: ['MoWe 5:30PM - 6:45PM'],
    room,
  };
}

const summary = (...terms) => ({
  terms: terms.map((term) => ({ term, complete: true, failedSubjects: [] })),
});

test('toSection maps the term from the record and parses dates and times', () => {
  const section = toSection(record(SPRING, '3001', 'West Bldg W101', '01/27/2027 - 05/24/2027'));
  assert.equal(section.term, SPRING);
  assert.equal(section.startDate, '2027-01-27');
  assert.equal(section.endDate, '2027-05-24');
  assert.deepEqual(section.meetings, [{ days: ['Mo', 'We'], startMinutes: 1050, endMinutes: 1125 }]);
  assert.throws(() => toSection({ ...record(FALL, '1', 'r', '08/28/2026 - 12/21/2026'), term: '' }),
    /Bad term/);
});

test('sections are grouped per term in the summary order', () => {
  const byTerm = buildSectionsByTerm([
    record(SPRING, '2', 'West Bldg W101', '01/27/2027 - 05/24/2027'),
    record(FALL, '1', 'West Bldg W101', '08/28/2026 - 12/21/2026'),
    record(FALL, '3', 'West Bldg W102', '08/28/2026 - 12/21/2026'),
  ], summary(FALL, SPRING));
  assert.deepEqual([...byTerm.keys()], [FALL, SPRING]);
  assert.equal(byTerm.get(FALL).length, 2);
  assert.equal(byTerm.get(SPRING).length, 1);
  assert.equal(byTerm.get(SPRING)[0].term, SPRING);
});

test('an incomplete term, an unlisted term or an empty summary stops the seed', () => {
  const rows = [record(FALL, '1', 'West Bldg W101', '08/28/2026 - 12/21/2026')];
  assert.throws(() => buildSectionsByTerm(rows, {
    terms: [{ term: FALL, complete: false }],
  }), /not complete/);
  assert.throws(() => buildSectionsByTerm(rows, summary(SPRING)), /not in the summary/);
  assert.throws(() => buildSectionsByTerm(rows, { terms: [] }), /no terms/);
  assert.throws(() => buildSectionsByTerm(rows, {}), /no terms/);
});

// Sections collection that holds documents and understands deleteMany({ term }).
function fakeSectionsCollection(initial) {
  const state = { docs: [...initial], log: [] };
  return {
    state,
    async deleteMany(filter) {
      const before = state.docs.length;
      state.docs = state.docs.filter((doc) => doc.term !== filter.term);
      state.log.push(`delete ${filter.term}`);
      return { deletedCount: before - state.docs.length };
    },
    async insertMany(docs) {
      state.docs.push(...docs);
      state.log.push(`insert ${docs[0]?.term}`);
      return { insertedCount: docs.length };
    },
  };
}

function fakeClient() {
  const transactions = [];
  return {
    transactions,
    startSession() {
      return {
        async withTransaction(work) {
          const result = await work();
          transactions.push('commit');
          return result;
        },
        async endSession() {},
      };
    },
  };
}

test('seed:sections replaces each term in the file, in its own transaction, and leaves others', async () => {
  const winter = '2027 Winter Term';
  const collection = fakeSectionsCollection([
    { term: FALL, classNumber: 'old-fall' },
    { term: winter, classNumber: 'winter-stays' },
    { term: SPRING, classNumber: 'old-spring' },
  ]);
  const client = fakeClient();
  const byTerm = buildSectionsByTerm([
    record(FALL, '1', 'West Bldg W101', '08/28/2026 - 12/21/2026'),
    record(SPRING, '2', 'West Bldg W101', '01/27/2027 - 05/24/2027'),
    record(SPRING, '3', 'West Bldg W102', '01/27/2027 - 05/24/2027'),
  ], summary(FALL, SPRING));

  const results = await saveAllTerms(client, collection, byTerm);
  assert.deepEqual(results.map((item) => [item.term, item.counts]), [
    [FALL, { removed: 1, added: 1 }],
    [SPRING, { removed: 1, added: 2 }],
  ]);
  assert.equal(client.transactions.length, 2);
  assert.deepEqual(collection.state.log, [
    `delete ${FALL}`, `insert ${FALL}`, `delete ${SPRING}`, `insert ${SPRING}`,
  ]);
  const left = collection.state.docs.map((doc) => doc.classNumber).sort();
  assert.deepEqual(left, ['1', '2', '3', 'winter-stays']);
});

test('seed:sections run twice leaves one copy of each term', async () => {
  const collection = fakeSectionsCollection([]);
  const client = fakeClient();
  const make = () => buildSectionsByTerm(
    [record(FALL, '1', 'West Bldg W101', '08/28/2026 - 12/21/2026')], summary(FALL),
  );
  await saveAllTerms(client, collection, make());
  const second = await saveAllTerms(client, collection, make());
  assert.deepEqual(second[0].counts, { removed: 1, added: 1 });
  assert.equal(collection.state.docs.length, 1);
});

test('saveSections for a term with no sections only deletes', async () => {
  const collection = fakeSectionsCollection([{ term: FALL }]);
  const counts = await saveSections(fakeClient(), collection, FALL, []);
  assert.deepEqual(counts, { removed: 1, added: 0 });
});

test('sections need every room to exist before anything is written', async () => {
  const sections = [{ room: 'West Bldg W101' }, { room: 'Missing Bldg 1' }];
  const rooms = { find: () => ({ async toArray() { return [{ _id: 'west-bldg-w101',
    room: 'West Bldg W101' }]; } }) };
  const previous = process.exitCode;
  const errors = console.error;
  console.error = () => {};
  try {
    assert.equal(await addRoomIds(rooms, sections), false);
  } finally {
    console.error = errors;
    process.exitCode = previous;
  }
  assert.equal(sections[0].roomId, 'west-bldg-w101');
});
