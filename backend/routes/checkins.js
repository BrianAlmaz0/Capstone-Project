import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import { engine } from './availability.js';
import { checkinWindow, validateDuration } from '../services/checkins.js';

export default function checkinsRouter(db) {
  const router = Router();
  const collection = db.collection('checkins');
  router.get('/counts', async (_req, res, next) => {
    try {
      const rows = await collection.aggregate([
        { $match: { endsAt: { $gt: new Date() } } },
        { $group: { _id: '$roomId', count: { $sum: 1 } } },
      ]).toArray();
      res.json(Object.fromEntries(rows.map((row) => [row._id, row.count])));
    } catch (error) { next(error); }
  });
  router.get('/window/:roomId', (req, res) => {
    try { res.json(checkinWindow(engine, req.params.roomId)); }
    catch (error) { res.status(400).json({ error: error.message, code: error.code }); }
  });
  router.use(requireAuth);
  const publicCheckin = (item) => item ? ({ roomId: item.roomId, startedAt: item.startedAt, endsAt: item.endsAt }) : null;
  router.get('/mine', async (req, res, next) => {
    try { res.json(publicCheckin(await collection.findOne({ _id: req.user.userId, endsAt: { $gt: new Date() } }))); }
    catch (error) { next(error); }
  });
  router.put('/mine', async (req, res, next) => {
    try {
      const { roomId, durationMinutes } = req.body || {};
      const now = new Date();
      const window = checkinWindow(engine, roomId, now);
      if (!window.maxMinutes) return res.status(409).json({ error: 'This room is not available for a check-in now.', code: 'ROOM_UNAVAILABLE' });
      validateDuration(durationMinutes, window.maxMinutes);
      // The user ID is the unique key. Concurrent requests cannot create two active stays.
      const item = await collection.findOneAndUpdate({ _id: req.user.userId,
        $or: [{ roomId }, { endsAt: { $lte: now } }] },
      { $set: { roomId, endsAt: new Date(now.getTime() + durationMinutes * 60000), startedAt: now } },
      { upsert: true, returnDocument: 'after' });
      res.json(publicCheckin(item));
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: 'Leave your current room before checking in elsewhere.', code: 'ALREADY_CHECKED_IN' });
      if (typeof error.code === 'string') return res.status(400).json({ error: error.message, code: error.code });
      next(error);
    }
  });
  router.delete('/mine', async (req, res, next) => {
    try {
      await collection.updateOne({ _id: req.user.userId }, { $set: { endsAt: new Date() } });
      res.status(204).end();
    } catch (error) { next(error); }
  });
  return router;
}
