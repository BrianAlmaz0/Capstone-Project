import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { rateLimit } from 'express-rate-limit';
import requireAuth, { AUTH_REQUIRED } from '../middleware/requireAuth.js';
import optionalAuth from '../middleware/optionalAuth.js';
import { engine } from './availability.js';
import { cleanRoomId } from '../utils.js';

export function validatePost(body, now = new Date()) {
  const { category, text, relevantUntil = null } = body || {};
  if (!['locked', 'event', 'tutoring', 'general'].includes(category)) {
    throw new Error('Choose a valid category.');
  }
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 500) {
    throw new Error('Write an update between 1 and 500 characters.');
  }
  let end = null;
  if (relevantUntil !== null && relevantUntil !== '') {
    if (typeof relevantUntil !== 'string') throw new Error('Choose a valid end time.');
    end = new Date(relevantUntil);
    if (!Number.isFinite(end.getTime()) || end <= now) {
      throw new Error('The end time must be in the future.');
    }
  }
  return { category, text: text.trim(), relevantUntil: end };
}

// Public display name: first name plus last initial, e.g. "Maria Gonzalez" -> "Maria G.".
// Full names stay in the database; only API responses are shortened.
// A missing name means the author deleted their account (see services/account-data.js).
export function publicAuthorName(name) {
  if (name === null || name === undefined) return 'Deleted student';
  if (typeof name !== 'string') return 'Student';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'Student';
  if (words.length === 1) return words[0];
  const lastInitial = Array.from(words.at(-1))[0].toUpperCase();
  return `${words[0]} ${lastInitial}.`;
}

export default function discussionsRouter(db, roomEngine = engine) {
  const router = Router();
  const posts = db.collection('roomUpdates');
  const likes = db.collection('roomUpdateLikes');
  const reports = db.collection('roomUpdateReports');
  const isAdmin = async req => Boolean(req.user?.email) && Boolean(await db.collection('users').findOne({
    email: req.user.email.toLowerCase(), role: 'admin', status: { $ne: 'suspended' },
  }, { projection: { _id: 1 } }));
  function id(value) {
    const isObjectIdString = typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
    return isObjectIdString ? new ObjectId(value) : null;
  }

  const wrap = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };

  // Public reading; a valid token adds like/owner flags, a bad or expired one is ignored.
  router.use(optionalAuth);
  router.get('/moderation', requireAuth, wrap(async (req, res) => {
    if (!(await isAdmin(req))) return res.status(403).json({ error: 'Administrator access required.' });
    const items = await reports.aggregate([
      { $match: { resolvedAt: null } },
      { $sort: { createdAt: -1 } },
      { $limit: 100 },
      { $lookup: { from: 'roomUpdates', localField: 'postId', foreignField: '_id', as: 'post' } },
      {
        $project: {
          reason: 1,
          createdAt: 1,
          postId: 1,
          'post.text': 1,
          'post.roomId': 1,
          'post.deletedAt': 1,
        },
      },
    ]).toArray();
    res.json({ items });
  }));
  router.patch('/moderation/:reportId', requireAuth, wrap(async (req, res) => {
    if (!(await isAdmin(req))) return res.status(403).json({ error: 'Administrator access required.' });
    const reportId = id(req.params.reportId);
    if (!reportId) return res.status(400).json({ error: 'Invalid report.' });
    const notFound = () => res.status(404).json({ error: 'Report not found or already resolved.' });
    const report = await reports.findOne({ _id: reportId, resolvedAt: null });
    if (!report) return notFound();
    // The browser removes the post first, then resolves the report. So the outcome is
    // "removed" only if someone other than the author deleted the post; else "dismissed".
    const post = await posts.findOne({ _id: report.postId });
    const removed = Boolean(post?.deletedAt && post.deletedBy && post.deletedBy !== post.authorId);
    const result = await reports.updateOne(
      { _id: reportId, resolvedAt: null },
      {
        $set: {
          resolvedAt: new Date(),
          resolvedBy: req.user.userId,
          outcome: removed ? 'removed' : 'dismissed',
        },
      },
    );
    if (result.matchedCount === 0) return notFound();
    res.status(204).end();
  }));
  router.get('/room/:roomId', wrap(async (req, res) => {
    const { sort = 'recent', period = 'today', offset = '0' } = req.query;
    const validFilters = ['recent', 'likes'].includes(sort)
      && ['today', 'week', 'all'].includes(period)
      && /^\d+$/.test(String(offset))
      && Number(offset) <= 10000;
    if (!validFilters) return res.status(400).json({ error: 'Invalid discussion filters.' });
    // Trim once so a padded ID matches what the availability engine validated.
    const roomId = cleanRoomId(req.params.roomId) ?? '';
    const match = { roomId, deletedAt: null };
    if (period === 'week') match.createdAt = { $gte: new Date(Date.now() - 7 * 86400000) };
    if (period === 'today') {
      const dayOf = date => ({
        $dateToString: { date, format: '%Y-%m-%d', timezone: 'America/New_York' },
      });
      match.$expr = { $eq: [dayOf('$createdAt'), dayOf('$$NOW')] };
    }
    const userId = req.user?.userId || '';
    const items = await posts.aggregate([
      { $match: match },
      {
        $lookup: {
          from: 'roomUpdateLikes',
          localField: '_id',
          foreignField: 'postId',
          as: 'likes',
        },
      },
      {
        $addFields: {
          likeCount: { $size: '$likes' },
          liked: { $in: [userId, '$likes.userId'] },
          isOwner: { $eq: ['$authorId', userId] },
        },
      },
      {
        $sort: sort === 'likes'
          ? { likeCount: -1, createdAt: -1, _id: -1 }
          : { createdAt: -1, _id: -1 },
      },
      { $skip: Number(offset) },
      { $limit: 21 },
      {
        $project: {
          roomId: 1,
          authorName: 1,
          text: 1,
          category: 1,
          createdAt: 1,
          editedAt: 1,
          relevantUntil: 1,
          likeCount: 1,
          liked: 1,
          isOwner: 1,
        },
      },
    ]).toArray();
    const page = items.slice(0, 20).map(item => ({
      ...item,
      authorName: publicAuthorName(item.authorName),
    }));
    res.json({
      items: page,
      hasMore: items.length > 20,
      isModerator: await isAdmin(req),
      reportingEnabled: true,
    });
  }));
  // Scoped to the write prefixes so unknown paths fall through to the app's 404.
  router.use(['/room', '/post'], requireAuth);
  const actionLimiter = rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => req.user.userId,
    message: { error: 'Too many actions. Please wait a minute.' },
  });
  router.use(['/room', '/post'], actionLimiter);
  const postLimiter = rateLimit({
    windowMs: 60000,
    limit: 3,
    keyGenerator: req => req.user.userId,
    message: { error: 'Please wait a minute before posting again.' },
  });
  router.post('/room/:roomId', postLimiter, wrap(async (req, res) => {
    // Trim once so the stored ID is the same one that was validated.
    const roomId = cleanRoomId(req.params.roomId) ?? '';
    let content;
    try {
      if (!roomEngine.hasRoom(roomId)) throw new Error(`unknown room ID: ${roomId}`);
      content = validatePost(req.body);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    const user = await db.collection('users').findOne({ _id: id(req.user.userId) });
    if (!user) return res.status(401).json({ error: 'Account no longer exists.', code: AUTH_REQUIRED });
    const result = await posts.insertOne({
      ...content,
      roomId,
      authorId: req.user.userId,
      authorName: user.name,
      createdAt: new Date(),
      editedAt: null,
      deletedAt: null,
      deletedBy: null,
    });
    res.status(201).json({ id: result.insertedId });
  }));
  // Every mutation resolves the post first, and never trusts an author supplied by the browser.
  router.param('postId', async (req, res, next, value) => {
    try {
      const postId = id(value);
      const post = postId && await posts.findOne({ _id: postId, deletedAt: null });
      if (!post) return res.status(404).json({ error: 'Update not found.' });
      req.post = post;
      next();
    } catch (e) {
      next(e);
    }
  });
  router.patch('/post/:postId', wrap(async (req, res) => {
    if (req.post.authorId !== req.user.userId) {
      return res.status(403).json({ error: 'You can only edit your own updates.' });
    }
    let content;
    try {
      content = validatePost(req.body);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    const changes = { ...content, editedAt: new Date() };
    // validatePost reports a missing key as null, which would clear the end time.
    // A body without the key means "leave it alone", so only set it when present.
    if (!('relevantUntil' in req.body)) delete changes.relevantUntil;
    await posts.updateOne({ _id: req.post._id, deletedAt: null }, { $set: changes });
    res.status(204).end();
  }));
  router.delete('/post/:postId', wrap(async (req, res) => {
    if (req.post.authorId !== req.user.userId && !(await isAdmin(req))) {
      return res.status(403).json({ error: 'You can only delete your own updates.' });
    }
    // The deletedAt filter keeps the first deleter if two requests race.
    await posts.updateOne(
      { _id: req.post._id, deletedAt: null },
      { $set: { deletedAt: new Date(), deletedBy: req.user.userId } },
    );
    res.status(204).end();
  }));
  router.put('/post/:postId/like', wrap(async (req, res) => {
    try {
      await likes.updateOne(
        { postId: req.post._id, userId: req.user.userId },
        { $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
    res.status(204).end();
  }));
  router.delete('/post/:postId/like', wrap(async (req, res) => {
    await likes.deleteOne({ postId: req.post._id, userId: req.user.userId });
    res.status(204).end();
  }));
  router.post('/post/:postId/report', wrap(async (req, res) => {
    const reason = req.body?.reason;
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 300) {
      return res.status(400).json({ error: 'Provide a reason up to 300 characters.' });
    }
    try {
      await reports.updateOne(
        { postId: req.post._id, userId: req.user.userId },
        { $setOnInsert: { reason: reason.trim(), createdAt: new Date(), resolvedAt: null } },
        { upsert: true },
      );
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
    res.status(204).end();
  }));
  router.use((error, req, res, _next) => {
    // The full error stays in the server log; the student only gets the generic message
    console.error(`${req.method} ${req.originalUrl} failed:`, error);
    res.status(500).json({ error: 'Room updates are temporarily unavailable. Please retry.' });
  });
  return router;
}
