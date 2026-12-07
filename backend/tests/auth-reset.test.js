import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';

process.env.JWT_SECRET = 'test-secret';
delete process.env.EMAIL_PROVIDER; // codes are only printed, never emailed

const { default: authRouter } = await import('../routes/auth.js');

const EMAIL = 'ada@myhunter.cuny.edu';

// One user kept in memory, with just enough of updateOne for the auth routes
function setup(user) {
  const state = { user: user && { _id: new ObjectId(), email: EMAIL, ...user } };
  const users = {
    async findOne({ email }) {
      return state.user && state.user.email === email ? { ...state.user } : null;
    },
    // Fails like the unique email index when the one user already has this email
    async insertOne(doc) {
      if (state.user && state.user.email === doc.email) throw Object.assign(new Error('dup'), { code: 11000 });
      state.user = { _id: new ObjectId(), ...doc };
      return { insertedId: state.user._id };
    },
    async updateOne(filter, update) {
      const doc = state.user;
      const limit = filter.verificationAttempts?.$lt;
      if (!doc || (limit !== undefined && (doc.verificationAttempts ?? 0) >= limit)) {
        return { modifiedCount: 0 };
      }
      Object.assign(doc, update.$set);
      for (const [key, by] of Object.entries(update.$inc ?? {})) doc[key] = (doc[key] ?? 0) + by;
      for (const key of Object.keys(update.$unset ?? {})) delete doc[key];
      return { modifiedCount: 1 };
    },
  };
  const router = authRouter({ collection: () => users });
  async function call(path, body) {
    const layer = router.stack.find((item) => item.route?.path === path);
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(value) { this.body = value; return this; },
    };
    // Skip the rate limiters: only the handler (the last layer) runs
    await layer.route.stack.at(-1).handle({ body }, res, (error) => { throw error; });
    return res;
  }
  return { state, call };
}

// Runs fn and returns the codes it printed to the terminal
async function printedCodes(fn) {
  const log = mock.method(console, 'log', () => {});
  try {
    await fn();
    return log.mock.calls.map((c) => /: (\d{6})$/.exec(String(c.arguments[0]))?.[1]).filter(Boolean);
  } finally {
    log.mock.restore();
  }
}

const verifiedUser = () => ({ isVerified: true, passwordHash: bcrypt.hashSync('Old-pass1', 4) });

test('forgot-password gives the same reply whether or not the account exists', async () => {
  const known = setup(verifiedUser());
  const unknown = setup(null);
  const a = await known.call('/forgot-password', { email: EMAIL });
  const b = await unknown.call('/forgot-password', { email: EMAIL });
  assert.equal(a.statusCode, 200);
  assert.deepEqual(a.body, b.body);
});

test('a reset code sets the new password, and logs the student in', async () => {
  const { state, call } = setup(verifiedUser());
  const [code] = await printedCodes(() => call('/forgot-password', { email: ` ${EMAIL.toUpperCase()} ` }));
  assert.match(code, /^\d{6}$/);

  const res = await call('/reset-password', { email: EMAIL, code, password: 'New-pass1' });
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token);
  assert.equal(await bcrypt.compare('New-pass1', state.user.passwordHash), true);
  // The code is used up
  assert.equal(state.user.verificationCodeHash, undefined);
  const again = await call('/reset-password', { email: EMAIL, code, password: 'Other-pass1' });
  assert.equal(again.statusCode, 400);
});

test('a reset also verifies an account that never was', async () => {
  const { state, call } = setup({ isVerified: false, passwordHash: bcrypt.hashSync('Old-pass1', 4) });
  const [code] = await printedCodes(() => call('/forgot-password', { email: EMAIL }));
  const res = await call('/reset-password', { email: EMAIL, code, password: 'New-pass1' });
  assert.equal(res.statusCode, 200);
  assert.equal(state.user.isVerified, true);
});

test('wrong reset codes are counted, and the sixth guess is refused even if right', async () => {
  const { state, call } = setup(verifiedUser());
  const [code] = await printedCodes(() => call('/forgot-password', { email: EMAIL }));
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) {
    const res = await call('/reset-password', { email: EMAIL, code: wrong, password: 'New-pass1' });
    assert.equal(res.statusCode, 400);
  }
  const res = await call('/reset-password', { email: EMAIL, code, password: 'New-pass1' });
  assert.equal(res.body.error, 'Too many wrong attempts. Request a new code.');
  assert.equal(await bcrypt.compare('Old-pass1', state.user.passwordHash), true);
});

test('a reset needs a strong password', async () => {
  const { call } = setup(verifiedUser());
  const [code] = await printedCodes(() => call('/forgot-password', { email: EMAIL }));
  const res = await call('/reset-password', { email: EMAIL, code, password: 'short' });
  assert.equal(res.statusCode, 400);
});

test('a second code within a minute is refused', async () => {
  const { call } = setup(verifiedUser());
  await printedCodes(() => call('/forgot-password', { email: EMAIL }));
  const res = await call('/forgot-password', { email: EMAIL });
  assert.equal(res.statusCode, 429);
});

test('verify-email still refuses an account that is already verified', async () => {
  const { call } = setup(verifiedUser());
  const [code] = await printedCodes(() => call('/forgot-password', { email: EMAIL }));
  const res = await call('/verify-email', { email: EMAIL, code, password: 'New-pass1' });
  assert.equal(res.body.error, 'This email is already verified. Log in instead.');
});

test('resend-code refuses verified accounts and sends them no code', async () => {
  const { state, call } = setup(verifiedUser());
  let res;
  const codes = await printedCodes(async () => {
    res = await call('/resend-code', { email: EMAIL });
  });
  assert.deepEqual(codes, []);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, {
    error: 'This email is already verified. Log in instead.',
    alreadyVerified: true,
  });
  // Nothing was stored either, so no code or cooldown is left on the account
  assert.equal(state.user.verificationCodeHash, undefined);
  assert.equal(state.user.lastCodeSentAt, undefined);
});

test('resend-code still sends a code to an unverified account', async () => {
  const { call } = setup({ isVerified: false });
  let res;
  const codes = await printedCodes(async () => {
    res = await call('/resend-code', { email: EMAIL });
  });
  assert.equal(codes.length, 1);
  assert.equal(res.statusCode, 200);
});

test('signup on a verified email says to log in and leaves the account alone', async () => {
  const { state, call } = setup(verifiedUser());
  const before = { ...state.user };
  const res = await call('/signup', { name: 'Someone', email: EMAIL, password: 'New-pass1' });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.alreadyVerified, true);
  assert.equal(res.body.error, 'A user with that email already exists. Log in instead.');
  assert.deepEqual(state.user, before);
});

test('signup on an unverified email says it can still be verified', async () => {
  const { call } = setup({ isVerified: false });
  const res = await call('/signup', { name: 'Someone', email: EMAIL, password: 'New-pass1' });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.alreadyVerified, false);
});

test('resend-code gives the same reply for an email with no account', async () => {
  const { call } = setup(null);
  const res = await call('/resend-code', { email: EMAIL });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'If that account is waiting for verification, a new code has been sent.');
});
