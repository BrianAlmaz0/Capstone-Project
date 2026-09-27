import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import requireAuth from '../middleware/requireAuth.js';
import { toObjectId } from '../utils.js';

const DUPLICATE_KEY = 11000; // MongoDB error code when a unique index is violated
const MIN_PASSWORD_LENGTH = 8;

function createToken(user) {
  return jwt.sign({ userId: user._id.toString(), email: user.email }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
}

// The user fields that are safe to send back to the client
function publicUser(user) {
  return { _id: user._id, name: user.name, email: user.email };
}

export default function authRouter(db) {
  const router = Router();
  const users = db.collection('users');

  // POST create an account, then log in
  router.post('/signup', async (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (typeof name !== 'string' || !name || typeof email !== 'string' || !email) {
      return res.status(400).json({ error: 'name and email are required' });
    }
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res
        .status(400)
        .json({ error: `password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    }
    const user = {
      name,
      email: email.trim().toLowerCase(),
      passwordHash: await bcrypt.hash(password, 10),
      createdAt: new Date(),
    };
    try {
      const result = await users.insertOne(user);
      user._id = result.insertedId;
    } catch (err) {
      if (err.code === DUPLICATE_KEY) {
        return res.status(409).json({ error: 'A user with that email already exists' });
      }
      throw err;
    }
    res.status(201).json({ user: publicUser(user), token: createToken(user) });
  });

  // POST log in with email + password
  router.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'email and password are required' });
    }
    const user = await users.findOne({ email: email.trim().toLowerCase() });
    // Same error either way, so login can't be used to check which emails have accounts
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    res.json({ user: publicUser(user), token: createToken(user) });
  });

  // GET the logged-in user
  router.get('/me', requireAuth, async (req, res) => {
    const user = await users.findOne({ _id: toObjectId(req.user.userId) });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(publicUser(user));
  });

  return router;
}
