import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { toObjectId } from '../utils.js';
import { anonymizeUserData, newAnonymousId } from '../services/account-data.js';

const MAX_NAME_LENGTH = 100;

const HIDE_SECRETS = {
  projection: {
    passwordHash: 0,
    verificationCodeHash: 0,
    verificationExpiresAt: 0,
    verificationAttempts: 0,
    lastCodeSentAt: 0,
    anonymousId: 0,
  },
};

// Reuses the anonymous id from an earlier attempt, so a retry after a failure re-keys the
// leftover data under the same id instead of creating a second one.
async function getOrCreateAnonymousId(users, user) {
  if (user.anonymousId) return user.anonymousId;
  // Only set it if still missing, in case a second request is deleting the same account
  await users.updateOne(
    { _id: user._id, anonymousId: { $exists: false } },
    { $set: { anonymousId: newAnonymousId() } },
  );
  const saved = await users.findOne({ _id: user._id }, { projection: { anonymousId: 1 } });
  return saved.anonymousId;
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
    res.json({ ...user, role: user.role ?? 'student', status: user.status ?? 'active' });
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

  // DELETE the logged-in user's account. Needs the password again, so a stolen token alone
  // can't do it.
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
    // Their posts, plans and likes stay, but under an anonymous id with no name.
    const anonymousId = await getOrCreateAnonymousId(users, user);
    await anonymizeUserData(db, req.user.userId, anonymousId);
    await users.deleteOne({ _id });
    res.status(204).end();
  });

  return router;
}
