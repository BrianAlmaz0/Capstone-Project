/*Anonymizes data left behind by accounts that were deleted before accounts were anonymized.
  Usage: npm run anonymize:deleted            (dry run: only prints counts, changes nothing)
         npm run anonymize:deleted -- --apply (writes the changes)

  What it does:
   1. Collects every user id found in roomUpdates, roomUpdateLikes, roomUpdateReports,
      plannedSessions, checkins
      and checkinLog.
   2. Keeps the ids that belong to no existing user and don't start with "deleted-" yet.
   3. Prints how many documents each collection has for those ids, and how many posts
      still show a name although their author is gone.
   4. With --apply: gives each of those ids its own new anonymous id and anonymizes its data
      (the same code that runs when a student deletes their account), then removes any
      author name still left on posts of already anonymized authors.
*/

import { MongoClient } from 'mongodb';
import {
  ANONYMOUS_PREFIX,
  anonymizeUserData,
  clearDeletedAuthorNames,
  findOrphanIds,
  newAnonymousId,
} from '../services/account-data.js';

// Settings

// Pass --apply to write the changes (step 4)
const APPLY = process.argv.includes('--apply');

// Every place a user id is stored: [collection, field]
const USER_ID_FIELDS = [
  ['roomUpdates', 'authorId'],
  ['roomUpdates', 'deletedBy'],
  ['roomUpdateLikes', 'userId'],
  ['roomUpdateReports', 'userId'],
  ['roomUpdateReports', 'resolvedBy'],
  ['plannedSessions', 'userId'],
  ['checkins', '_id'],
  ['checkinLog', 'userId'],
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();

  try {
    const db = client.db();
    const orphanIds = await findOrphanIdsInDatabase(db);

    await printCounts(db, orphanIds);
    if (!APPLY) {
      console.log('Dry run: nothing was changed. Re-run with --apply to anonymize.');
      return;
    }

    for (const userId of orphanIds) {
      await anonymizeUserData(db, userId, newAnonymousId());
    }
    await clearDeletedAuthorNames(db);
    console.log(`Anonymized ${orphanIds.length} deleted user(s)`);
  } finally {
    await client.close();
  }
}

// Steps 1 and 2: read the ids from the database and keep the orphaned ones

async function findOrphanIdsInDatabase(db) {
  const referencedIds = [];
  for (const [collection, field] of USER_ID_FIELDS) {
    referencedIds.push(...(await db.collection(collection).distinct(field)));
  }

  const users = await db.collection('users').find({}).project({ _id: 1 }).toArray();
  const existingIds = users.map((user) => user._id.toString());

  return findOrphanIds(referencedIds, existingIds);
}

// Step 3: show what would change

async function printCounts(db, orphanIds) {
  console.log(`Deleted users with data left: ${orphanIds.length}`);
  for (const [collection, field] of USER_ID_FIELDS) {
    const count = await db.collection(collection).countDocuments({ [field]: { $in: orphanIds } });
    console.log(`  ${collection}.${field}: ${count}`);
  }

  const namedPosts = await db.collection('roomUpdates').countDocuments({
    authorName: { $ne: null },
    $or: [{ authorId: { $in: orphanIds } }, { authorId: { $regex: `^${ANONYMOUS_PREFIX}` } }],
  });
  console.log(`  roomUpdates still showing an author name: ${namedPosts}`);
}

await main();
