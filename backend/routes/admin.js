import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import requireAdmin from '../middleware/requireAdmin.js';
import { writeAdminAudit } from '../services/admin-audit.js';
import { newYorkParts } from '../services/new-york-time.js';
import { newYorkLocalToDate } from '../services/planned-sessions.js';
import { cleanRoomId, toObjectId } from '../utils.js';
import { engine } from './availability.js';
import { parseHistoryQuery, roomCheckinHistory } from '../services/checkin-history.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const summaryPath = path.resolve(__dirname, '../../web-scraper/data/scrape-summary.json');
const PAGE_SIZE_MAX = 100;

function pageOptions(query) {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 25);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > PAGE_SIZE_MAX) {
    return null;
  }
  return { page, limit, skip: (page - 1) * limit };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function startOfToday() {
  const value = newYorkParts();
  return newYorkLocalToDate(`${value.year}-${value.month}-${value.day}`, '00:00');
}

async function readScrapeSummary() {
  try {
    return JSON.parse(await fs.readFile(summaryPath, 'utf8'));
  } catch {
    return null;
  }
}

export default function adminRouter(db, roomEngine = engine) {
  const router = Router();
  const users = db.collection('users');
  const reports = db.collection('roomUpdateReports');
  const posts = db.collection('roomUpdates');
  router.use(requireAdmin(users));

  router.get('/dashboard', async (_req, res, next) => {
    try {
      const now = new Date();
      const today = startOfToday();
      const [activeCheckins, checkinsToday, upcomingPlans, totalUsers, newUsers, pendingReports,
        updatesToday, popularRooms, scrape, roomCount] = await Promise.all([
        db.collection('checkins').countDocuments({ endsAt: { $gt: now } }),
        db.collection('checkinLog').countDocuments({ startedAt: { $gte: today } }),
        db.collection('plannedSessions').countDocuments({ cancelledAt: null, endsAt: { $gt: now } }),
        users.countDocuments({}),
        users.countDocuments({ createdAt: { $gte: new Date(now.getTime() - 7 * 86400000) } }),
        reports.countDocuments({ resolvedAt: null }),
        posts.countDocuments({ createdAt: { $gte: today }, deletedAt: null }),
        db.collection('checkinLog').aggregate([
          { $match: { startedAt: { $gte: new Date(now.getTime() - 30 * 86400000) } } },
          { $group: { _id: '$roomId', checkins: { $sum: 1 } } },
          { $sort: { checkins: -1, _id: 1 } },
          { $limit: 5 },
        ]).toArray(),
        readScrapeSummary(),
        db.collection('rooms').countDocuments({}),
      ]);
      res.json({
        metrics: { activeCheckins, checkinsToday, upcomingPlans, totalUsers, newUsers, pendingReports, updatesToday },
        popularRooms: popularRooms.map(row => ({ roomId: row._id, checkins: row.checkins })),
        dataHealth: scrape ? {
          term: scrape.term,
          scrapedAt: scrape.scrapedAt,
          complete: scrape.complete,
          failedSubjects: scrape.failedSubjects?.length ?? 0,
          totalRooms: scrape.totalRooms,
          databaseRooms: roomCount,
        } : null,
      });
    } catch (error) { next(error); }
  });

  router.get('/reports', async (req, res, next) => {
    try {
      const paging = pageOptions(req.query);
      if (!paging) return res.status(400).json({ error: 'Invalid pagination.' });
      const filter = {};
      if (req.query.status === 'pending') filter.resolvedAt = null;
      else if (req.query.status === 'resolved') filter.resolvedAt = { $ne: null };
      else if (req.query.status && req.query.status !== 'all') return res.status(400).json({ error: 'Invalid report status.' });
      const [items, total] = await Promise.all([
        reports.aggregate([
          { $match: filter }, { $sort: { createdAt: -1 } }, { $skip: paging.skip }, { $limit: paging.limit },
          { $lookup: { from: 'roomUpdates', localField: 'postId', foreignField: '_id', as: 'post' } },
          { $project: { userId: 0, 'post.authorId': 0 } },
        ]).toArray(),
        reports.countDocuments(filter),
      ]);
      res.json({ items, total, page: paging.page, limit: paging.limit });
    } catch (error) { next(error); }
  });

  router.patch('/reports/:id', async (req, res, next) => {
    try {
      const reportId = toObjectId(req.params.id);
      const { resolution, reason } = req.body ?? {};
      if (!reportId || !['dismissed', 'post_removed'].includes(resolution)
          || typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500) {
        return res.status(400).json({ error: 'Choose a resolution and provide a reason up to 500 characters.' });
      }
      const report = await reports.findOne({ _id: reportId, resolvedAt: null });
      if (!report) return res.status(404).json({ error: 'Pending report not found.' });
      const now = new Date();
      if (resolution === 'post_removed') {
        await posts.updateOne(
          { _id: report.postId, deletedAt: null },
          { $set: { deletedAt: now, deletedBy: req.user.userId } },
        );
      }
      const resolved = await reports.updateOne({ _id: reportId, resolvedAt: null }, { $set: {
        resolution, resolutionReason: reason.trim(), resolvedAt: now, resolvedBy: req.user.userId,
      } });
      if (!resolved.matchedCount) {
        return res.status(409).json({ error: 'This report was resolved by another administrator.' });
      }
      await writeAdminAudit(db, req, resolution === 'post_removed' ? 'post.removed' : 'report.dismissed',
        { type: 'report', id: reportId }, reason.trim(), { postId: String(report.postId) });
      res.status(204).end();
    } catch (error) { next(error); }
  });

  router.get('/users', async (req, res, next) => {
    try {
      const paging = pageOptions(req.query);
      if (!paging) return res.status(400).json({ error: 'Invalid pagination.' });
      const filter = {};
      if (req.query.status && !['active', 'suspended'].includes(req.query.status)) return res.status(400).json({ error: 'Invalid status.' });
      if (req.query.status === 'suspended') filter.status = 'suspended';
      if (req.query.status === 'active') filter.$or = [{ status: 'active' }, { status: { $exists: false } }];
      if (req.query.verified === 'true') filter.isVerified = true;
      if (req.query.verified === 'false') filter.isVerified = false;
      if (typeof req.query.search === 'string' && req.query.search.trim()) {
        const match = new RegExp(escapeRegex(req.query.search.trim().slice(0, 100)), 'i');
        filter.$and = [{ $or: [{ name: match }, { email: match }] }];
      }
      const projection = { passwordHash: 0, verificationCodeHash: 0, verificationExpiresAt: 0,
        verificationAttempts: 0, lastCodeSentAt: 0, anonymousId: 0 };
      const [items, total] = await Promise.all([
        users.find(filter, { projection }).sort({ createdAt: -1, _id: -1 }).skip(paging.skip).limit(paging.limit).toArray(),
        users.countDocuments(filter),
      ]);
      res.json({ items: items.map(user => ({ ...user, role: user.role ?? 'student', status: user.status ?? 'active' })), total, page: paging.page, limit: paging.limit });
    } catch (error) { next(error); }
  });

  router.get('/users/:id', async (req, res, next) => {
    try {
      const _id = toObjectId(req.params.id);
      if (!_id) return res.status(400).json({ error: 'Invalid user.' });
      const user = await users.findOne({ _id }, { projection: { passwordHash: 0, verificationCodeHash: 0,
        verificationExpiresAt: 0, verificationAttempts: 0, lastCodeSentAt: 0, anonymousId: 0 } });
      if (!user) return res.status(404).json({ error: 'User not found.' });
      const userId = String(_id);
      const [checkins, plans, updates, reportsMade] = await Promise.all([
        db.collection('checkinLog').countDocuments({ userId }),
        db.collection('plannedSessions').countDocuments({ userId }),
        posts.countDocuments({ authorId: userId }),
        reports.countDocuments({ userId }),
      ]);
      res.json({ ...user, role: user.role ?? 'student', status: user.status ?? 'active', activity: { checkins, plans, updates, reports: reportsMade } });
    } catch (error) { next(error); }
  });

  router.patch('/users/:id/status', async (req, res, next) => {
    try {
      const _id = toObjectId(req.params.id);
      const { status, reason } = req.body ?? {};
      if (!_id || !['active', 'suspended'].includes(status) || typeof reason !== 'string'
          || !reason.trim() || reason.trim().length > 500) {
        return res.status(400).json({ error: 'Choose a status and provide a reason up to 500 characters.' });
      }
      if (String(_id) === req.user.userId && status === 'suspended') {
        return res.status(409).json({ error: 'You cannot suspend your own account.' });
      }
      const changes = status === 'suspended'
        ? { status, suspendedAt: new Date(), suspendedBy: req.user.userId, suspensionReason: reason.trim() }
        : { status: 'active', suspendedAt: null, suspendedBy: null, suspensionReason: null };
      const result = await users.updateOne({ _id }, { $set: changes });
      if (!result.matchedCount) return res.status(404).json({ error: 'User not found.' });
      await writeAdminAudit(db, req, status === 'suspended' ? 'user.suspended' : 'user.restored',
        { type: 'user', id: _id }, reason.trim());
      res.status(204).end();
    } catch (error) { next(error); }
  });

  router.patch('/users/:id/role', async (req, res, next) => {
    try {
      const _id = toObjectId(req.params.id);
      const { role, reason } = req.body ?? {};
      if (!_id || !['student', 'admin'].includes(role) || typeof reason !== 'string'
          || !reason.trim() || reason.trim().length > 500) {
        return res.status(400).json({ error: 'Choose a role and provide a reason up to 500 characters.' });
      }
      const target = await users.findOne({ _id }, { projection: { role: 1, isVerified: 1 } });
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (role === 'admin' && !target.isVerified) return res.status(409).json({ error: 'Only verified accounts can be administrators.' });
      if (target.role === 'admin' && role === 'student') {
        const adminCount = await users.countDocuments({ role: 'admin' });
        if (adminCount <= 1) return res.status(409).json({ error: 'The final administrator cannot be demoted.' });
      }
      await users.updateOne({ _id }, { $set: { role } });
      await writeAdminAudit(db, req, 'user.role_changed', { type: 'user', id: _id }, reason.trim(), { from: target.role ?? 'student', to: role });
      res.status(204).end();
    } catch (error) { next(error); }
  });

  router.get('/analytics', async (req, res, next) => {
    try {
      const days = Number(req.query.days ?? 30);
      if (![7, 30, 90].includes(days)) return res.status(400).json({ error: 'Analytics range must be 7, 30, or 90 days.' });
      const since = new Date(Date.now() - days * 86400000);
      const [dailyCheckins, popularRooms, averageDuration, updates, reportsCount, registrations] = await Promise.all([
        db.collection('checkinLog').aggregate([{ $match: { startedAt: { $gte: since } } },
          { $group: { _id: { $dateToString: { date: '$startedAt', format: '%Y-%m-%d', timezone: 'America/New_York' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
        db.collection('checkinLog').aggregate([{ $match: { startedAt: { $gte: since } } },
          { $group: { _id: '$roomId', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]).toArray(),
        db.collection('checkinLog').aggregate([{ $match: { startedAt: { $gte: since }, endsAt: { $type: 'date' } } },
          { $group: { _id: null, minutes: { $avg: { $divide: [{ $subtract: ['$endsAt', '$startedAt'] }, 60000] } }, earlyDepartures: { $sum: { $cond: [{ $ne: ['$leftEarlyAt', null] }, 1, 0] } }, total: { $sum: 1 } } }]).toArray(),
        posts.countDocuments({ createdAt: { $gte: since } }), reports.countDocuments({ createdAt: { $gte: since } }),
        users.countDocuments({ createdAt: { $gte: since } }),
      ]);
      res.json({ days, dailyCheckins: dailyCheckins.map(x => ({ date: x._id, count: x.count })),
        popularRooms: popularRooms.map(x => ({ roomId: x._id, count: x.count })),
        averageDurationMinutes: Math.round(averageDuration[0]?.minutes ?? 0),
        earlyDepartureRate: averageDuration[0]?.total ? averageDuration[0].earlyDepartures / averageDuration[0].total : 0,
        updates, reports: reportsCount, registrations });
    } catch (error) { next(error); }
  });

  router.get('/data-health', async (_req, res, next) => {
    try {
      const [summary, databaseRooms, databaseSections] = await Promise.all([
        readScrapeSummary(), db.collection('rooms').countDocuments({}), db.collection('sections').countDocuments({}),
      ]);
      res.json({ summary, database: { rooms: databaseRooms, sections: databaseSections },
        warnings: !summary ? ['Scrape summary could not be read.'] : [
          ...(!summary.complete ? ['The latest scrape is incomplete.'] : []),
          ...(summary.totalRooms !== databaseRooms ? ['Scraper and database room counts do not match.'] : []),
          ...(summary.totalSectionsParsed !== databaseSections ? ['Scraper and database section counts do not match.'] : []),
        ] });
    } catch (error) { next(error); }
  });

  router.get('/audit-log', async (req, res, next) => {
    try {
      const paging = pageOptions(req.query);
      if (!paging) return res.status(400).json({ error: 'Invalid pagination.' });
      const collection = db.collection('adminAuditLog');
      const [items, total] = await Promise.all([
        collection.find({}).sort({ createdAt: -1, _id: -1 }).skip(paging.skip).limit(paging.limit).toArray(),
        collection.countDocuments({}),
      ]);
      res.json({ items, total, page: paging.page, limit: paging.limit });
    } catch (error) { next(error); }
  });

  // Admins can inspect a room's check-in history, but there is intentionally no endpoint that
  // follows one student across rooms.
  router.get('/rooms/:roomId/checkins', async (req, res, next) => {
    try {
    const roomId = cleanRoomId(req.params.roomId) ?? '';
    // A room with no classes this term is still a room.
    if (!roomEngine.hasRoom(roomId)) return res.status(404).json({ error: 'Room not found.' });
    const query = parseHistoryQuery(req.query);
    if (query.error) return res.status(400).json({ error: query.error });
    res.json(await roomCheckinHistory(db, { roomId, ...query }));
    } catch (error) { next(error); }
  });

  return router;
}
