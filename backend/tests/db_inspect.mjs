/*Database helper for tests/run_tests.py. Prints one JSON object to stdout.
  Run from backend/ so --env-file-if-exists=.env finds the database settings:

    node --env-file-if-exists=.env tests/db_inspect.mjs stats
    node --env-file-if-exists=.env tests/db_inspect.mjs delete-test-users
    node --env-file-if-exists=.env tests/db_inspect.mjs purge-test-data post <postId>
    node --env-file-if-exists=.env tests/db_inspect.mjs purge-test-data user <userId>
    node --env-file-if-exists=.env tests/db_inspect.mjs checkin-log user <userId>

  stats              counts and duplicate checks for `rooms` and `sections`
  delete-test-users  removes every account the test suite created (hssf-test-*@myhunter.cuny.edu)
  purge-test-data    hard-deletes everything one test account created (posts, likes, reports,
                     plans, check-in and its log). The owner is named by:
                       post <postId>  a test post whose author was anonymized (deleted-...)
                       user <userId>  an existing account whose email matches the test emails
                     Anything else is refused, so real data can't be purged by mistake.
  checkin-log        read-only: prints { rows } with the check-in log rows of a test account
                     (user <userId>); refused unless its email matches the test emails
*/

import { MongoClient, ObjectId } from 'mongodb';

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

// Finds the id the test data is stored under, or throws if it isn't clearly test data
async function findTestOwnerId(db, kind, id) {
  if (!ObjectId.isValid(id)) throw new Error(`Not an id: ${id}`);
  if (kind === 'post') {
    const post = await db.collection('roomUpdates').findOne({ _id: new ObjectId(id) });
    // Only a post the test already deleted through the API (so anonymized) may be purged
    if (!post?.authorId?.startsWith('deleted-')) throw new Error('Not an anonymized post');
    return post.authorId;
  }
  if (kind === 'user') {
    const user = await db.collection('users').findOne({ _id: new ObjectId(id) });
    if (!TEST_EMAIL_RE.test(user?.email ?? '')) throw new Error('Not a test account');
    return id;
  }
  throw new Error('Name the owner as: post <postId> | user <userId>');
}

async function purgeTestData(db, kind, id) {
  const ownerId = await findTestOwnerId(db, kind, id);
  const posts = await db.collection('roomUpdates').find({ authorId: ownerId }).toArray();
  const onTheirPosts = { postId: { $in: posts.map((post) => post._id) } };
  const byOwner = { userId: ownerId };

  const deleteFrom = async (name, filter) =>
    (await db.collection(name).deleteMany(filter)).deletedCount;

  const purged = {
    roomUpdateLikes: await deleteFrom('roomUpdateLikes', onTheirPosts)
      + await deleteFrom('roomUpdateLikes', byOwner),
    roomUpdateReports: await deleteFrom('roomUpdateReports', onTheirPosts)
      + await deleteFrom('roomUpdateReports', byOwner),
    roomUpdates: await deleteFrom('roomUpdates', { authorId: ownerId }),
    plannedSessions: await deleteFrom('plannedSessions', byOwner),
    checkins: await deleteFrom('checkins', { _id: ownerId }),
    checkinLog: await deleteFrom('checkinLog', byOwner),
  };
  return { purged };
}

const LOG_FIELDS = { _id: 0, roomId: 1, startedAt: 1, endsAt: 1, leftEarlyAt: 1 };

async function checkinLog(db, kind, id) {
  if (kind !== 'user') throw new Error('Name the owner as: user <userId>');
  const ownerId = await findTestOwnerId(db, kind, id);
  const rows = await db.collection('checkinLog')
    .find({ userId: ownerId }, { projection: LOG_FIELDS })
    .sort({ startedAt: 1 })
    .toArray();
  return { rows };
}

const COMMANDS = {
  stats,
  'delete-test-users': deleteTestUsers,
  'purge-test-data': purgeTestData,
  'checkin-log': checkinLog,
};
const command = COMMANDS[process.argv[2]];
if (!command) {
  console.error(`Usage: db_inspect.mjs ${Object.keys(COMMANDS).join(' | ')}`);
  process.exit(2);
}

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
await client.connect();
try {
  console.log(JSON.stringify(await command(client.db(), ...process.argv.slice(3))));
} finally {
  await client.close();
}
