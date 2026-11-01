import { ObjectId } from 'mongodb';
import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import { engine } from './availability.js';
import { plannedSessionWindow, validatePlannedDuration } from '../services/planned-sessions.js';

const publicPlan = plan => ({
  id: plan._id.toString(), roomId: plan.roomId,
  startsAt: plan.startsAt, endsAt: plan.endsAt, createdAt: plan.createdAt,
});

export default function plannedSessionsRouter(db) {
  const router = Router();
  const plans = db.collection('plannedSessions');

  router.get('/window/:roomId', (req, res) => {
    try {
      const window = plannedSessionWindow(engine, req.params.roomId, req.query);
      res.json({ ...window, startsAt: window.startsAt.toISOString() });
    } catch (error) {
      res.status(400).json({ error: error.message, code: error.code });
    }
  });
  router.get('/room/:roomId/count', async (req, res, next) => {
    try {
      const at = new Date(String(req.query.at || ''));
      if (!Number.isFinite(at.getTime())) return res.status(400).json({ error: 'Choose a valid session time.' });
      const count = await plans.countDocuments({ roomId: req.params.roomId, cancelledAt: null, startsAt: { $lte: at }, endsAt: { $gt: at } });
      res.json({ count });
    } catch (error) { next(error); }
  });

  router.use(requireAuth);
  router.get('/mine', async (req, res, next) => {
    try {
      const items = await plans.find({ userId: req.user.userId, cancelledAt: null, endsAt: { $gt: new Date() } }).sort({ startsAt: 1 }).toArray();
      res.json(items.map(publicPlan));
    } catch (error) { next(error); }
  });
  router.post('/mine', async (req, res, next) => {
    try {
      const { roomId, date, time, durationMinutes } = req.body || {};
      const now = new Date();
      const window = plannedSessionWindow(engine, roomId, { date, time }, now);
      if (window.startsAt.getTime() <= now.getTime() + 5 * 60_000) {
        return res.status(409).json({ error: 'This time starts now. Use Check in now instead.', code: 'USE_CHECK_IN' });
      }
      if (!window.maxMinutes) return res.status(409).json({ error: 'A class is scheduled in this room at that time.', code: 'ROOM_UNAVAILABLE' });
      validatePlannedDuration(durationMinutes, window.maxMinutes);
      const endsAt = new Date(window.startsAt.getTime() + durationMinutes * 60_000);
      const overlap = await plans.findOne({ userId: req.user.userId, cancelledAt: null, startsAt: { $lt: endsAt }, endsAt: { $gt: window.startsAt } });
      if (overlap) return res.status(409).json({ error: 'This overlaps another planned session.', code: 'OVERLAPPING_PLAN' });
      const item = { userId: req.user.userId, roomId, startsAt: window.startsAt, endsAt, createdAt: now, cancelledAt: null };
      const result = await plans.insertOne(item);
      res.status(201).json(publicPlan({ ...item, _id: result.insertedId }));
    } catch (error) {
      if (typeof error.code === 'string') return res.status(400).json({ error: error.message, code: error.code });
      next(error);
    }
  });
  router.delete('/mine/:id', async (req, res, next) => {
    try {
      const id = ObjectId.isValid(req.params.id) ? new ObjectId(req.params.id) : null;
      if (!id) return res.status(400).json({ error: 'Invalid planned session.' });
      const result = await plans.updateOne({ _id: id, userId: req.user.userId, cancelledAt: null }, { $set: { cancelledAt: new Date() } });
      if (!result.matchedCount) return res.status(404).json({ error: 'Planned session not found.' });
      res.status(204).end();
    } catch (error) { next(error); }
  });
  return router;
}
