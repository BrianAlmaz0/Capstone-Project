import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { toObjectId } from '../utils.js';

const MAX_NAME_LENGTH = 100;

const HIDE_SECRETS = {
  projection: {
    passwordHash: 0,
    verificationCodeHash: 0,
    verificationExpiresAt: 0,
    verificationAttempts: 0,
    lastCodeSentAt: 0,
  },
};

// Deletes everything the student created. Other collections store the user id as the token's
// string, not an ObjectId; checkins use it as the document _id.
async function deleteUserData(db, userId) {
  const myPosts = db.collection('roomUpdates').find({ authorId: userId }).project({ _id: 1 });
  const posts = await myPosts.toArray();
  const postIds = posts.map((post) => post._id);
  // Likes and reports go before the posts, so a retry can still find the posts after a failure
  await db.collection('roomUpdateLikes').deleteMany({ postId: { $in: postIds } });
  await db.collection('roomUpdateReports').deleteMany({ postId: { $in: postIds } });
  await db.collection('roomUpdateLikes').deleteMany({ userId });
  await db.collection('roomUpdateReports').deleteMany({ userId });
  await db.collection('roomUpdates').deleteMany({ authorId: userId });
  await db.collection('plannedSessions').deleteMany({ userId });
  await db.collection('checkins').deleteOne({ _id: userId });
}

// Every route here runs behind requireAuth (see server.js), so req.user is always set.
// Routes only ever act on the caller's own account: the id comes from the token, never the URL.
// Accounts are created through /api/auth/signup, and email can't be changed.
export default function usersRouter(db) {
  const router = Router();
  const users = db.collection('users');

  // GET the logged-in user's profile
  router.get('/me', async (req, res) => {
    const user = await users.findOne({ _id: toObjectId(req.user.userId) }, HIDE_SECRETS);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });

  // PATCH change the logged-in user's name
  router.patch('/me', async (req, res) => {
    const { name } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_NAME_LENGTH) {
      return res.status(400).json({ error: `name must be 1-${MAX_NAME_LENGTH} characters` });
    }
    const user = await users.findOneAndUpdate(
      { _id: toObjectId(req.user.userId) },
      { $set: { name: name.trim() } },
      { returnDocument: 'after', ...HIDE_SECRETS },
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });

  // DELETE the logged-in user's account. Needs the password again, so a stolen token alone can't do it.
  router.delete('/me', async (req, res) => {
    const { password } = req.body ?? {};
    if (typeof password !== 'string') {
      return res.status(400).json({ error: 'password is required' });
    }
    const _id = toObjectId(req.user.userId);
    const user = await users.findOne({ _id });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Incorrect password' });
    }
    // Data first, user last: if a step fails, the account still exists and the student can retry.
    await deleteUserData(db, req.user.userId);
    await users.deleteOne({ _id });
    res.status(204).end();
  });

  return router;
}
