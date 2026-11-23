import { randomBytes } from 'node:crypto';

// Ids of deleted accounts start with this, so they can't be mistaken for a real user id
export const ANONYMOUS_PREFIX = 'deleted-';

export function newAnonymousId() {
  return `${ANONYMOUS_PREFIX}${randomBytes(8).toString('hex')}`;
}

// Returns the sorted user ids that are referenced somewhere but belong to no existing user
// and were not anonymized yet. Non-string values (such as a missing resolvedBy) are ignored.
export function findOrphanIds(referencedIds, existingUserIds) {
  const existing = new Set(existingUserIds);
  const orphans = referencedIds.filter(
    (id) => typeof id === 'string' && !existing.has(id) && !id.startsWith(ANONYMOUS_PREFIX),
  );
  return [...new Set(orphans)].sort();
}

// Older anonymized posts may still carry the name; the anonymous author must never show one.
export async function clearDeletedAuthorNames(db) {
  const filter = { authorId: { $regex: `^${ANONYMOUS_PREFIX}` }, authorName: { $ne: null } };
  await db.collection('roomUpdates').updateMany(filter, { $set: { authorName: null } });
}

// Keeps what the student created but removes who they are, by replacing their user id with
// anonymousId everywhere. Other collections store the token's userId string, not an ObjectId;
// checkins use it as the document _id. Every step can be run again after a failure.
export async function anonymizeUserData(db, userId, anonymousId) {
  const now = new Date();

  await db.collection('roomUpdates').updateMany(
    { authorId: userId },
    { $set: { authorId: anonymousId, authorName: null } },
  );
  await db.collection('roomUpdateLikes').updateMany(
    { userId },
    { $set: { userId: anonymousId } },
  );
  await db.collection('roomUpdateReports').updateMany(
    { userId },
    { $set: { userId: anonymousId } },
  );
  // An administrator who resolved reports is identified by userId too
  await db.collection('roomUpdateReports').updateMany(
    { resolvedBy: userId },
    { $set: { resolvedBy: anonymousId } },
  );
  // An administrator who removed a post is stored on it as deletedBy
  await db.collection('roomUpdates').updateMany(
    { deletedBy: userId },
    { $set: { deletedBy: anonymousId } },
  );

  // Cancel upcoming plans first, so a deleted student stops counting toward a room
  const plans = db.collection('plannedSessions');
  await plans.updateMany(
    { userId, cancelledAt: null, endsAt: { $gt: now } },
    { $set: { cancelledAt: now } },
  );
  await plans.updateMany({ userId }, { $set: { userId: anonymousId } });

  await db.collection('checkinLog').updateMany({ userId }, { $set: { userId: anonymousId } });

  await moveCheckin(db, userId, anonymousId, now);
}

// A document's _id can't change, so the check-in is copied under the anonymous id and the
// original removed. The copy is ended so it no longer counts as someone being in the room.
async function moveCheckin(db, userId, anonymousId, now) {
  const checkins = db.collection('checkins');
  const checkin = await checkins.findOne({ _id: userId });
  if (!checkin) return;
  // End the log row first: until the original is deleted a retry still sees the live stay and
  // ends the row again, so a failure in between never leaves a future end time in the history.
  if (checkin.endsAt > now && checkin.logId) {
    await db.collection('checkinLog').updateOne(
      { _id: checkin.logId },
      { $set: { endsAt: now, leftEarlyAt: now } },
    );
  }
  const endsAt = checkin.endsAt < now ? checkin.endsAt : now;
  // Upsert, so a retry after a failure before the delete doesn't hit a duplicate key
  await checkins.replaceOne(
    { _id: anonymousId },
    { ...checkin, _id: anonymousId, endsAt },
    { upsert: true },
  );
  await checkins.deleteOne({ _id: userId });
}
