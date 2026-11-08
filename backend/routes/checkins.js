import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { rateLimit } from 'express-rate-limit';
import requireAuth from '../middleware/requireAuth.js';
import { engine } from './availability.js';
import { checkinUpdate, checkinWindow, validateDuration } from '../services/checkins.js';
import { cleanRoomId } from '../utils.js';

function publicCheckin(item) {
  if (!item) return null;
  return { roomId: item.roomId, startedAt: item.startedAt, endsAt: item.endsAt };
}

export default function checkinsRouter(db) {
  const router = Router();
  const collection = db.collection('checkins');
  // One row per stay, kept for good so a future admin view can show the history
  const log = db.collection('checkinLog');
  const checkinWriteLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => req.user.userId,
    message: { error: 'Too many check-in changes. Please wait a minute.' },
  });

  router.get('/counts', async (_req, res, next) => {
    try {
      const rows = await collection.aggregate([
        { $match: { endsAt: { $gt: new Date() } } },
        { $group: { _id: '$roomId', count: { $sum: 1 } } },
      ]).toArray();
      res.json(Object.fromEntries(rows.map((row) => [row._id, row.count])));
    } catch (error) {
      next(error);
    }
  });

  router.get('/window/:roomId', (req, res) => {
    try {
      const roomId = cleanRoomId(req.params.roomId) ?? '';
      res.json(checkinWindow(engine, roomId));
    } catch (error) {
      res.status(400).json({ error: error.message, code: error.code });
    }
  });

  router.use(requireAuth);

  router.get('/mine', async (req, res, next) => {
    try {
      const item = await collection.findOne({
        _id: req.user.userId,
        endsAt: { $gt: new Date() },
      });
      res.json(publicCheckin(item));
    } catch (error) {
      next(error);
    }
  });

  router.put('/mine', checkinWriteLimiter, async (req, res, next) => {
    try {
      const { durationMinutes } = req.body || {};
      const roomId = cleanRoomId(req.body?.roomId);
      if (!roomId) return res.status(400).json({ error: 'Choose a room.' });
      const now = new Date();
      const window = checkinWindow(engine, roomId, now);
      if (window.isClosed) {
        return res.status(409).json({
          error: 'Check-ins are available from 7:00 AM to 11:00 PM.',
          code: 'CLOSED',
        });
      }
      if (!window.maxMinutes) {
        return res.status(409).json({
          error: 'This room is not available for a check-in now.',
          code: 'ROOM_UNAVAILABLE',
        });
      }
      validateDuration(durationMinutes, window.maxMinutes);
      // The user ID is the unique key. Concurrent requests cannot create two active stays.
      const endsAt = new Date(now.getTime() + durationMinutes * 60000);
      const newLogId = new ObjectId();
      const item = await collection.findOneAndUpdate(
        {
          _id: req.user.userId,
          $or: [{ roomId }, { endsAt: { $lte: now } }],
        },
        checkinUpdate(roomId, now, endsAt, newLogId),
        { upsert: true, returnDocument: 'after' },
      );
      // One upsert for new stays and extensions: $setOnInsert keeps the original startedAt, and
      // a row lost to a crash between the two writes is created again on the next check-in.
      await log.updateOne(
        { _id: item.logId },
        {
          $set: { endsAt },
          $setOnInsert: { userId: req.user.userId, roomId, startedAt: now, leftEarlyAt: null },
        },
        { upsert: true },
      );
      res.json(publicCheckin(item));
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          error: 'Leave your current room before checking in elsewhere.',
          code: 'ALREADY_CHECKED_IN',
        });
      }
      if (typeof error.code === 'string') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      next(error);
    }
  });

  router.delete('/mine', checkinWriteLimiter, async (req, res, next) => {
    try {
      const now = new Date();
      // Only a live stay can be left, so leaving twice or after expiry rewrites no history
      const ended = await collection.findOneAndUpdate(
        { _id: req.user.userId, endsAt: { $gt: now } },
        { $set: { endsAt: now } },
        { returnDocument: 'before' },
      );
      if (ended?.logId) {
        await log.updateOne({ _id: ended.logId }, { $set: { endsAt: now, leftEarlyAt: now } });
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
