import { Router } from 'express';
import { toObjectId } from '../utils.js';

const DUPLICATE_KEY = 11000; // MongoDB error code when a unique index is violated

const HIDE_SECRETS = {
  projection: {
    passwordHash: 0,
    verificationCodeHash: 0,
    verificationExpiresAt: 0,
    verificationAttempts: 0,
    lastCodeSentAt: 0,
  },
};

export default function usersRouter(db) {
  const router = Router();
  const users = db.collection('users');

  // GET all users
  router.get('/', async (req, res) => {
    res.json(await users.find({}, HIDE_SECRETS).toArray());
  });

  // GET specific user
  router.get('/:id', async (req, res) => {
    const _id = toObjectId(req.params.id);
    const user = _id && (await users.findOne({ _id }, HIDE_SECRETS));
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });

  // POST create a user
  router.post('/', async (req, res) => {
    const { name, email } = req.body ?? {};
    if (typeof name !== 'string' || !name || typeof email !== 'string' || !email) {
      return res.status(400).json({ error: 'name and email are required' });
    }
    const user = { name, email: email.trim().toLowerCase(), createdAt: new Date() };
    try {
      const result = await users.insertOne(user);
      res.status(201).json({ _id: result.insertedId, ...user });
    } catch (err) {
      if (err.code === DUPLICATE_KEY) {
        return res.status(409).json({ error: 'A user with that email already exists' });
      }
      throw err;
    }
  });

  // PUT update a user
  router.put('/:id', async (req, res) => {
    const _id = toObjectId(req.params.id);
    const { name, email } = req.body ?? {};
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (email !== undefined) {
      if (typeof email !== 'string') return res.status(400).json({ error: 'email must be a string' });
      updates.email = email.trim().toLowerCase();
    }
    try {
      const user =
        _id &&
        (await users.findOneAndUpdate({ _id }, { $set: updates }, { returnDocument: 'after', ...HIDE_SECRETS }));
      if (!user) return res.status(404).json({ error: 'User not found' });
      res.json(user);
    } catch (err) {
      if (err.code === DUPLICATE_KEY) {
        return res.status(409).json({ error: 'A user with that email already exists' });
      }
      throw err;
    }
  });

  // DELETE a user
  router.delete('/:id', async (req, res) => {
    const _id = toObjectId(req.params.id);
    const user = _id && (await users.findOneAndDelete({ _id }, HIDE_SECRETS));
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });

  return router;
}
