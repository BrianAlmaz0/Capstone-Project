import { Router } from 'express';
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createAuthLimits } from '../middleware/rateLimit.js';
import requireAuth from '../middleware/requireAuth.js';
import { sendPasswordResetCode, sendVerificationCode } from '../services/email.js';
import { normalizeEmail, toObjectId } from '../utils.js';

const DUPLICATE_KEY = 11000; // MongoDB error code when a unique index is violated
const MIN_PASSWORD_LENGTH = 8;
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const ALLOWED_DOMAINS = ['hunter.cuny.edu', 'myhunter.cuny.edu', 'login.cuny.edu'];

// Exactly one plain address at an allowed domain. Only letters, digits and . _ % + - may come before
// the @. A looser check (such as "ends with @myhunter.cuny.edu") lets through
// "me@gmail.com, x@myhunter.cuny.edu", which the mailer reads as two recipients, so the code
// reaches an inbox outside CUNY. Commas, spaces, quotes and <> are what make that possible.
const CUNY_EMAIL = new RegExp(
  `^[a-z0-9._%+-]+@(?:${ALLOWED_DOMAINS.map((domain) => domain.replaceAll('.', '\\.')).join('|')})$`,
);

const CODE_LIFETIME_MS = 5 * 60 * 1000; // a code works for 5 minutes
const MAX_CODE_ATTEMPTS = 5; // wrong guesses allowed per code before a new one is needed
const RESEND_COOLDOWN_MS = 60 * 1000; // at most one new code per minute
// /verify-email and /resend-code reply with this for an account that is already verified
const ALREADY_VERIFIED = Object.freeze({
  error: 'This email is already verified. Log in instead.',
  alreadyVerified: true,
});

// Kept short on purpose: reads are not checked against the database, so a deleted account's
// token can still read until it expires (writes are refused: middleware/rejectDeletedAccounts.js).
export const TOKEN_LIFETIME = '1d';

export function createToken(user) {
  return jwt.sign({ userId: user._id.toString(), email: user.email }, process.env.JWT_SECRET, {
    expiresIn: TOKEN_LIFETIME,
  });
}

// The user fields that are safe to send back to the client
function publicUser(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role ?? 'student',
    status: user.status ?? 'active',
  };
}

// Expects an already normalized (lowercased) email
function isCunyEmail(email) {
  return email.length <= MAX_EMAIL_LENGTH && CUNY_EMAIL.test(email);
}

const PASSWORD_RULE = `password must be at least ${MIN_PASSWORD_LENGTH} characters and include an uppercase letter, a lowercase letter and a number`;

// The same rule the frontend's sign-up form shows (frontend/src/utils/validation.ts)
function isStrongPassword(password) {
  return (
    password.length >= MIN_PASSWORD_LENGTH &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password)
  );
}

// Creates a new 6-digit code. Returns the code (to email) and the fields to save on the user.
// Only a hash of the code is stored, the same way passwords are.
async function newVerificationCode() {
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  const now = Date.now();
  return {
    code,
    fields: {
      verificationCodeHash: await bcrypt.hash(code, 10),
      verificationExpiresAt: new Date(now + CODE_LIFETIME_MS),
      verificationAttempts: 0,
      lastCodeSentAt: new Date(now),
    },
  };
}

export default function authRouter(db) {
  const router = Router();
  const users = db.collection('users');
  const limits = createAuthLimits();

  // POST create an unverified account and email it a verification code
  router.post('/signup', limits.signup, async (req, res) => {
    const { name: rawName, email, password } = req.body ?? {};

    if (typeof rawName !== 'string' || !rawName.trim() || typeof email !== 'string' || !email) {
      return res.status(400).json({ error: 'name and email are required' });
    }
    const name = rawName.trim();
    if (name.length > MAX_NAME_LENGTH) {
      return res.status(400).json({ error: `name must be ${MAX_NAME_LENGTH} characters or fewer` });
    }
    if (typeof password !== 'string' || !isStrongPassword(password)) {
      return res.status(400).json({ error: PASSWORD_RULE });
    }
    const normalizedEmail = normalizeEmail(email);
    if (!isCunyEmail(normalizedEmail)) {
      return res
        .status(400)
        .json({ error: `email must be a single address ending in @${ALLOWED_DOMAINS.join(', @')}` });
    }

    const { code, fields } = await newVerificationCode();
    const user = {
      name,
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(password, 10),
      isVerified: false,
      role: 'student',
      status: 'active',
      ...fields,
      createdAt: new Date(),
    };
    try {
      await users.insertOne(user);
    } catch (err) {
      // Also covers unverified accounts. If someone else signed up with this email first, the owner
      // takes it over at /verify-email, which sets the password chosen by whoever has the code.
      // alreadyVerified tells the sign-up page whether to offer verifying the email. It reveals no
      // more than /verify-email and /resend-code already do.
      if (err.code === DUPLICATE_KEY) {
        const existing = await users.findOne(
          { email: normalizedEmail },
          { projection: { isVerified: 1 } },
        );
        if (existing?.isVerified) {
          return res.status(409).json({
            error: 'A user with that email already exists. Log in instead.',
            alreadyVerified: true,
          });
        }
        return res.status(409).json({
          error: 'A user with that email already exists. If it is not verified yet, use /api/auth/resend-code',
          alreadyVerified: false,
        });
      }
      throw err;
    }

    // The account is kept even if the email fails: the user can get a new code with /api/auth/resend-code
    const emailSent = await sendVerificationCode(user.email, code, CODE_LIFETIME_MS / 60_000);
    const message = emailSent
      ? 'Account created. Check your email for a verification code.'
      : "Account created, but the verification email couldn't be sent. Use /api/auth/resend-code to try again.";
    res.status(201).json({ message, email: user.email, emailSent });
  });

  // POST check a verification code and set the account's password; on success the user is verified
  // and logged in.
  // The password is set here, not kept from signup, because anyone can sign up with any CUNY
  // email. Only the inbox owner gets the code, so only they choose the password the account keeps.
  // Otherwise someone could sign up with a classmate's email first, wait for the classmate to
  // verify it, and then log in with the password they picked.
  router.post('/verify-email', limits.verifyEmail, (req, res) =>
    confirmCodeAndSetPassword(req, res, { forReset: false }),
  );

  // POST reset a forgotten password with a code from /forgot-password; logs the user in.
  // Proving the inbox also verifies an account that never was.
  router.post('/reset-password', limits.verifyEmail, (req, res) =>
    confirmCodeAndSetPassword(req, res, { forReset: true }),
  );

  // Shared by /verify-email and /reset-password: both prove the student owns the inbox with a
  // code, then set the password they choose. Only /verify-email refuses verified accounts.
  async function confirmCodeAndSetPassword(req, res, { forReset }) {
    const { email, code, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof code !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'email, code and password are required' });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ error: PASSWORD_RULE });
    }
    const user = await users.findOne({ email: normalizeEmail(email) });
    if (!forReset && user?.isVerified) {
      return res.status(400).json(ALREADY_VERIFIED);
    }
    if (!user?.verificationCodeHash || user.verificationExpiresAt < new Date()) {
      return res.status(400).json({ error: 'Invalid or expired code. Request a new one.' });
    }

    // Count the attempt before checking the code. The filter makes this safe even if
    // several guesses arrive at the same time: only MAX_CODE_ATTEMPTS of them get through.
    const counted = await users.updateOne(
      { _id: user._id, verificationAttempts: { $lt: MAX_CODE_ATTEMPTS } },
      { $inc: { verificationAttempts: 1 } },
    );
    if (counted.modifiedCount === 0) {
      return res.status(400).json({ error: 'Too many wrong attempts. Request a new code.' });
    }
    if (!(await bcrypt.compare(code, user.verificationCodeHash))) {
      return res.status(400).json({ error: 'Invalid or expired code. Request a new one.' });
    }

    await users.updateOne(
      { _id: user._id },
      {
        $set: { isVerified: true, passwordHash: await bcrypt.hash(password, 10) },
        $unset: { verificationCodeHash: '', verificationExpiresAt: '', verificationAttempts: '', lastCodeSentAt: '' },
      },
    );
    res.json({ user: publicUser(user), token: createToken(user) });
  }

  // POST send a new verification code (replaces the old one). A verified account gets an error
  // instead, the same one /verify-email gives. This reveals no more than /verify-email and
  // /signup already do.
  router.post('/resend-code', limits.resendCode, (req, res) =>
    sendNewCode(req, res, {
      refuse: (user) => user.isVerified && ALREADY_VERIFIED,
      wanted: (user) => !user.isVerified,
      send: sendVerificationCode,
      reply: 'If that account is waiting for verification, a new code has been sent.',
    }),
  );

  // POST email a password reset code. Shares resend-code's limits, so the two routes together
  // can't send an account more than 10 codes a day.
  router.post('/forgot-password', limits.resendCode, (req, res) =>
    sendNewCode(req, res, {
      wanted: () => true,
      send: sendPasswordResetCode,
      reply: 'If an account uses that email, a code to reset its password has been sent.',
    }),
  );

  async function sendNewCode(req, res, { refuse, wanted, send, reply }) {
    const { email } = req.body ?? {};
    if (typeof email !== 'string') {
      return res.status(400).json({ error: 'email is required' });
    }
    // Same reply whether or not the account exists, so this can't be used to look up emails
    const user = await users.findOne({ email: normalizeEmail(email) });
    const refusal = user && refuse?.(user);
    if (refusal) return res.status(400).json(refusal);
    // The email check catches accounts created before signup checked addresses strictly
    if (!user || !wanted(user) || !isCunyEmail(user.email)) return res.json({ message: reply });

    const waitMs = (user.lastCodeSentAt?.getTime() ?? 0) + RESEND_COOLDOWN_MS - Date.now();
    if (waitMs > 0) {
      return res
        .status(429)
        .json({ error: `Wait ${Math.ceil(waitMs / 1000)} seconds before requesting another code.` });
    }

    const { code, fields } = await newVerificationCode();
    await users.updateOne({ _id: user._id }, { $set: fields });
    // A failed send is only logged, so the reply stays the same and can't reveal which emails have accounts
    await send(user.email, code, CODE_LIFETIME_MS / 60_000);
    res.json({ message: reply });
  }

  // POST log in with email + password
  router.post('/login', limits.login, async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'email and password are required' });
    }
    const user = await users.findOne({ email: normalizeEmail(email) });
    // Same error either way, so login can't be used to check which emails have accounts
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'This account has been suspended. Contact an administrator.' });
    }
    if (!user.isVerified) {
      return res.status(403).json({
        error: 'Email not verified. Enter your code, or use /api/auth/resend-code for a new one.',
        needsVerification: true,
        email: user.email,
      });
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
