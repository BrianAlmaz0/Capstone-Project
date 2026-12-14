import express from 'express';
import { MongoClient } from 'mongodb';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import roomsRouter from './routes/rooms.js';
import usersRouter from './routes/users.js';
import adminRouter from './routes/admin.js';
import authRouter from './routes/auth.js';
import availabilityRouter from './routes/availability.js';
import requireAuth from './middleware/requireAuth.js';
import checkinsRouter from './routes/checkins.js';
import discussionsRouter from './routes/discussions.js';
import plannedSessionsRouter from './routes/planned-sessions.js';
import errorHandler from './middleware/errorHandler.js';
import { publicReadLimiter } from './middleware/rateLimit.js';
import rejectDeletedAccounts from './middleware/rejectDeletedAccounts.js';
import { checkEmailConfig } from './services/email.js';

const app = express();
const PORT = process.env.PORT || 3001;
const MONGODB_URI = process.env.MONGODB_URI;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDist = path.resolve(__dirname, '../frontend/dist');
// When a host puts a proxy in front of the server, set TRUST_PROXY to how many proxies there are
// (usually 1), so req.ip is the student's address and not the proxy's. The login limits
// (middleware/rateLimit.js) count by IP, so without it every student would share one count.
const TRUST_PROXY = process.env.TRUST_PROXY;

if (TRUST_PROXY) {
  app.set('trust proxy', /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY);
}
app.use(express.json());

// The production frontend can be hosted separately from this API (for example on Vercel).
// Set ALLOWED_ORIGINS to a comma-separated list of exact origins, such as
// https://my-project.vercel.app. Leaving it empty preserves same-origin local development.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ message: 'Hunter Study Space Finder API is running' });
});

// Safe to run on every startup.
async function createIndexes(db) {
  // No two users can share an email.
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('users').createIndex({ role: 1, status: 1 });
  await db.collection('users').createIndex({ createdAt: -1 });

  // Room updates: list a room's live posts newest first, and allow one like and one report
  // per student per post.
  await db.collection('roomUpdates').createIndex({ roomId: 1, deletedAt: 1, createdAt: -1 });
  await db.collection('roomUpdateLikes').createIndex({ postId: 1, userId: 1 }, { unique: true });
  await db.collection('roomUpdateReports').createIndex({ postId: 1, userId: 1 }, { unique: true });
  await db.collection('roomUpdateReports').createIndex({ resolvedAt: 1, createdAt: -1 });

  // Planned sessions: find overlapping sessions for a student and for a room.
  await db.collection('plannedSessions').createIndex({ userId: 1, startsAt: 1, endsAt: 1 });
  await db.collection('plannedSessions').createIndex({ roomId: 1, startsAt: 1, endsAt: 1 });

  // Check-ins: find the ones that have ended.
  await db.collection('checkins').createIndex({ endsAt: 1 });

  // Check-in log: the history of one room and of one student, newest first.
  await db.collection('checkinLog').createIndex({ roomId: 1, startedAt: -1 });
  await db.collection('checkinLog').createIndex({ userId: 1, startedAt: -1 });

  await db.collection('adminAuditLog').createIndex({ createdAt: -1 });
  await db.collection('adminAuditLog').createIndex({ adminId: 1, createdAt: -1 });
  await db.collection('adminAuditLog').createIndex({ targetType: 1, targetId: 1, createdAt: -1 });
}

async function start() {
  if (!MONGODB_URI) {
    console.error('MONGODB_URI is not set.');
    process.exit(1);
  }
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is not set.');
    process.exit(1);
  }
  checkEmailConfig();
  // Fail fast instead of waiting the driver's default 30s when the DB is unreachable
  const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const db = client.db();
  console.log('Connected to MongoDB');

  await createIndexes(db);

  // Caps public reads per IP; writes have their own limits
  app.use('/api', publicReadLimiter);
  app.use('/api', rejectDeletedAccounts(db.collection('users')));
  app.use('/api/auth', authRouter(db));
  app.use('/api/discussions', discussionsRouter(db));
  app.use('/api/plans', plannedSessionsRouter(db));
  app.use('/api/checkins', checkinsRouter(db));
  app.use('/api/admin', adminRouter(db));
  app.use('/api/availability', availabilityRouter());
  app.use('/api/rooms', roomsRouter(db));
  // Every /api/users route needs a logged-in user
  app.use('/api/users', requireAuth, usersRouter(db));

  // Unknown API requests always return JSON rather than the React application.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // In production, serve the Vite build from the same origin as the API. The fallback lets
  // React Router handle direct visits and browser refreshes on routes such as /spaces.
  app.use(express.static(frontendDist));
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });

  // Turns any error from the routes and static file handler into JSON. Must stay last.
  app.use(errorHandler);

  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});
