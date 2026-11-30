import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import requireAuth from '../middleware/requireAuth.js';
import { engine } from './availability.js';
import {
  plannedDayTimeline,
  plannedSessionWindow,
  validatePlannedDuration,
} from '../services/planned-sessions.js';
import { cleanRoomId, toObjectId } from '../utils.js';

const publicPlan = plan => ({
  id: plan._id.toString(),
  roomId: plan.roomId,
  startsAt: plan.startsAt,
  endsAt: plan.endsAt,
  createdAt: plan.createdAt,
});

// Caps upcoming plans per user so one account cannot inflate the public planned count.
const MAX_UPCOMING_PLANS = 10;

// The pre-insert overlap check can pass for two simultaneous requests, and a unique index
// cannot express overlapping ranges. So after inserting we look again: the plan with the
// smaller _id (created first) wins, which guarantees exactly one of two racing plans survives.
async function lostOverlapRace(plans, item, insertedId) {
  const others = await plans.find({
    _id: { $ne: insertedId },
    userId: item.userId,
    cancelledAt: null,
    startsAt: { $lt: item.endsAt },
    endsAt: { $gt: item.startsAt },
  }).toArray();
  return others.some(other => other._id.toString() < insertedId.toString());
}

export default function plannedSessionsRouter(db) {
  const router = Router();
  const plans = db.collection('plannedSessions');
  const planWriteLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => req.user.userId,
    message: { error: 'Too many plan changes. Please wait a minute.' },
  });

  router.get('/day/:roomId', (req, res) => {
    try {
      const roomId = cleanRoomId(req.params.roomId) ?? '';
      res.json(plannedDayTimeline(engine, roomId, String(req.query.date || '')));
    } catch (error) {
      res.status(400).json({ error: error.message, code: error.code });
    }
  });

  router.get('/window/:roomId', (req, res) => {
    try {
      const roomId = cleanRoomId(req.params.roomId) ?? '';
      const window = plannedSessionWindow(engine, roomId, req.query);
      res.json({ ...window, startsAt: window.startsAt.toISOString() });
    } catch (error) {
      res.status(400).json({ error: error.message, code: error.code });
    }
  });

  router.get('/room/:roomId/count', async (req, res, next) => {
    try {
      const at = new Date(String(req.query.at || ''));
      if (!Number.isFinite(at.getTime())) {
        return res.status(400).json({ error: 'Choose a valid session time.' });
      }
      const count = await plans.countDocuments({
        roomId: cleanRoomId(req.params.roomId) ?? '',
        cancelledAt: null,
        startsAt: { $lte: at },
        endsAt: { $gt: at },
      });
      res.json({ count });
    } catch (error) {
      next(error);
    }
  });

  router.use(requireAuth);

  router.get('/mine', async (req, res, next) => {
    try {
      const items = await plans
        .find({ userId: req.user.userId, cancelledAt: null, endsAt: { $gt: new Date() } })
        .sort({ startsAt: 1 })
        .toArray();
      res.json(items.map(publicPlan));
    } catch (error) {
      next(error);
    }
  });

  router.post('/mine', planWriteLimiter, async (req, res, next) => {
    try {
      const { date, time, durationMinutes } = req.body || {};
      const roomId = cleanRoomId(req.body?.roomId);
      if (!roomId) return res.status(400).json({ error: 'Choose a room.' });
      const now = new Date();
      const window = plannedSessionWindow(engine, roomId, { date, time }, now);
      if (window.startsAt.getTime() <= now.getTime() + 5 * 60_000) {
        return res.status(409).json({
          error: 'This time starts now. Use Check in now instead.',
          code: 'USE_CHECK_IN',
        });
      }
      if (!window.maxMinutes) {
        return res.status(409).json({
          error: 'A class is scheduled in this room at that time.',
          code: 'ROOM_UNAVAILABLE',
        });
      }
      validatePlannedDuration(durationMinutes, window.maxMinutes);
      const endsAt = new Date(window.startsAt.getTime() + durationMinutes * 60_000);
      const overlap = await plans.findOne({
        userId: req.user.userId,
        cancelledAt: null,
        startsAt: { $lt: endsAt },
        endsAt: { $gt: window.startsAt },
      });
      if (overlap) {
        return res.status(409).json({
          error: 'This overlaps another planned session.',
          code: 'OVERLAPPING_PLAN',
        });
      }
      const upcomingCount = await plans.countDocuments({
        userId: req.user.userId,
        cancelledAt: null,
        endsAt: { $gt: now },
      });
      if (upcomingCount >= MAX_UPCOMING_PLANS) {
        return res.status(409).json({
          error: `You can have up to ${MAX_UPCOMING_PLANS} upcoming plans. `
            + 'Cancel one to add another.',
          code: 'TOO_MANY_PLANS',
        });
      }
      const item = {
        userId: req.user.userId,
        roomId,
        startsAt: window.startsAt,
        endsAt,
        createdAt: now,
        cancelledAt: null,
      };
      const result = await plans.insertOne(item);
      if (await lostOverlapRace(plans, item, result.insertedId)) {
        await plans.deleteOne({ _id: result.insertedId });
        return res.status(409).json({
          error: 'This overlaps another planned session.',
          code: 'OVERLAPPING_PLAN',
        });
      }
      res.status(201).json(publicPlan({ ...item, _id: result.insertedId }));
    } catch (error) {
      if (typeof error.code === 'string') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      next(error);
    }
  });

  router.delete('/mine/:id', planWriteLimiter, async (req, res, next) => {
    try {
      const id = toObjectId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid planned session.' });
      const result = await plans.updateOne(
        { _id: id, userId: req.user.userId, cancelledAt: null },
        { $set: { cancelledAt: new Date() } },
      );
      if (!result.matchedCount) {
        return res.status(404).json({ error: 'Planned session not found.' });
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  return router;
}
