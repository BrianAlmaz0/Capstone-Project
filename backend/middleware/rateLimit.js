import { rateLimit } from 'express-rate-limit';
import { normalizeEmail } from '../utils.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Limits for the /api/auth routes. Each one is counted two ways:
//   per email  stops an attack on one account. Tight, because one student never needs many tries.
//   per IP     stops one machine from working through many accounts. Loose, because students on
//              Hunter's Wi-Fi can share a single public IP address.
// Counts are kept in memory, so they reset when the server restarts.
// Behind a hosting proxy, set TRUST_PROXY (see server.js) or every student shares the proxy's IP.
const LIMITS = {
  // Wrong passwords only: logging in successfully never counts
  loginPerEmail: { windowMs: 15 * MINUTE, limit: 10 },
  loginPerIp: { windowMs: 15 * MINUTE, limit: 100 },
  // Every new account sends an email, so this also caps the emails one IP can trigger
  signupPerIp: { windowMs: HOUR, limit: 30 },
  // Wrong codes only. Each code already allows just 5 guesses (routes/auth.js)
  verifyPerIp: { windowMs: 15 * MINUTE, limit: 50 },
  // Caps the codes an account can get, and so the guesses an attacker gets: 10 codes x 5 guesses a day
  resendPerEmail: { windowMs: DAY, limit: 10 },
  resendPerIp: { windowMs: HOUR, limit: 30 },
};

// "1 minute", "15 minutes", "24 hours"
function timeUntil(resetTime) {
  const ms = resetTime.getTime() - Date.now();
  const [count, unit] = ms > HOUR ? [Math.ceil(ms / HOUR), 'hour'] : [Math.max(1, Math.ceil(ms / MINUTE)), 'minute'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function byEmail(req) {
  const { email } = req.body ?? {};
  return typeof email === 'string' ? `email:${normalizeEmail(email)}` : 'email:';
}

function limiter({ windowMs, limit }, options = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8', // sends RateLimit and Retry-After headers
    legacyHeaders: false,
    // Same { error } shape as every other reply, so the frontend shows it as is
    message: (req) => ({ error: `Too many attempts. Try again in ${timeUntil(req.rateLimit.resetTime)}.` }),
    ...options,
  });
}

// One limit for every public read, per IP. It is generous on purpose: every open page polls the
// check-in counts every 15 seconds, and students on campus Wi-Fi can share a single IP address.
export const publicReadLimiter = rateLimit({
  windowMs: MINUTE,
  limit: 1000,
  skip: (req) => req.method !== 'GET',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a minute and try again.' },
});

// Creates a fresh set of limits. Called once, when the auth routes are set up.
export function createAuthLimits() {
  // A wrong password is a 401. A 403 (right password, email not verified yet) isn't counted.
  const wrongPassword = { requestWasSuccessful: (req, res) => res.statusCode !== 401, skipSuccessfulRequests: true };
  const failuresOnly = { skipSuccessfulRequests: true };

  return {
    login: [
      limiter(LIMITS.loginPerEmail, { ...wrongPassword, keyGenerator: byEmail }),
      limiter(LIMITS.loginPerIp, wrongPassword),
    ],
    signup: [limiter(LIMITS.signupPerIp)],
    verifyEmail: [limiter(LIMITS.verifyPerIp, failuresOnly)],
    resendCode: [
      limiter(LIMITS.resendPerEmail, { keyGenerator: byEmail }),
      limiter(LIMITS.resendPerIp),
    ],
  };
}
