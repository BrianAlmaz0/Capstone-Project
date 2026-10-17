/*Database helper for tests/run_tests.py. Prints one JSON object to stdout.
  Run from backend/ so --env-file-if-exists=.env finds the database settings:

    node --env-file-if-exists=.env tests/db_inspect.mjs stats
    node --env-file-if-exists=.env tests/db_inspect.mjs delete-test-users

  stats              counts and duplicate checks for `rooms` and `sections`
  delete-test-users  removes every account the test suite created (hssf-test-*@myhunter.cuny.edu)
*/

import { MongoClient } from 'mongodb';

// Must match TEST_EMAIL_PREFIX in run_tests.py
const TEST_EMAIL_RE = /^hssf-test-[0-9a-f]+@myhunter\.cuny\.edu$/;

// Every field of a section except _id. Two sections with all of these equal are duplicates.
const SECTION_FIELDS = [
  'term', 'subjectCode', 'subjectName', 'classNumber', 'section', 'courseTopic', 'instructionMode',
  'instructors', 'room', 'roomId', 'meetingDates', 'startDate', 'endDate', 'daysAndTimes', 'meetings',
];

async function stats(db) {
  const rooms = db.collection('rooms');
  const sections = db.collection('sections');

  return {
    rooms: {
      count: await rooms.countDocuments(),
      distinctRoomStrings: (await rooms.distinct('room')).length,
      oldFormat: await rooms.countDocuments({ room: { $exists: false } }),
    },
    sections: {
      count: await sections.countDocuments(),
      terms: await sections.distinct('term'),
      // Groups of sections that are identical in every field
      duplicateGroups: await countDuplicateGroups(sections),
      // Sections whose roomId doesn't match any room
      orphans: (await sections.distinct('roomId', { roomId: { $nin: await rooms.distinct('_id') } })).length,
    },
  };
}

async function countDuplicateGroups(collection) {
  const groupId = Object.fromEntries(SECTION_FIELDS.map((field) => [field, `$${field}`]));
  const [result] = await collection
    .aggregate([
      { $group: { _id: groupId, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $count: 'groups' },
    ])
    .toArray();
  return result?.groups ?? 0;
}

async function deleteTestUsers(db) {
  const { deletedCount } = await db.collection('users').deleteMany({ email: TEST_EMAIL_RE });
  return { deleted: deletedCount };
}

const COMMANDS = { stats, 'delete-test-users': deleteTestUsers };
const command = COMMANDS[process.argv[2]];
if (!command) {
  console.error(`Usage: db_inspect.mjs ${Object.keys(COMMANDS).join(' | ')}`);
  process.exit(2);
}

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
await client.connect();
try {
  console.log(JSON.stringify(await command(client.db())));
} finally {
  await client.close();
}
