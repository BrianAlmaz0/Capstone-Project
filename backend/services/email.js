// Sends emails to users.
//
// EMAIL_PROVIDER in .env picks how:
//   console (default)  only prints the code in the server terminal. Used for local testing and npm test.
//   gmail              sends a real email through Gmail. Needs EMAIL_USER (the Gmail address) and
//                      EMAIL_PASS (a Google App Password, not the account password).
//   resend             sends through Resend's HTTPS API. Needs RESEND_API_KEY and EMAIL_FROM
//                      (a sender at a verified Resend domain). This works on Render's free plan.
//
// The code is also printed in the terminal unless NODE_ENV=production, so it stays out of server logs.
import nodemailer from 'nodemailer';

const PROVIDERS = ['console', 'gmail', 'resend'];
const PROVIDER = process.env.EMAIL_PROVIDER || 'console';

let transport; // created on the first email, then reused

// Called once at startup, so a bad email setup stops the server instead of failing on the first signup
export function checkEmailConfig() {
  if (!PROVIDERS.includes(PROVIDER)) {
    throw new Error(`EMAIL_PROVIDER must be one of: ${PROVIDERS.join(', ')} (got "${PROVIDER}")`);
  }
  if (PROVIDER === 'gmail' && (!process.env.EMAIL_USER || !process.env.EMAIL_PASS)) {
    throw new Error('EMAIL_PROVIDER=gmail needs EMAIL_USER and EMAIL_PASS');
  }
  if (PROVIDER === 'resend' && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)) {
    throw new Error('EMAIL_PROVIDER=resend needs RESEND_API_KEY and EMAIL_FROM');
  }
  console.log(`Email: ${PROVIDER}`);
}

// What each kind of code is for: [label in the terminal, first line, why they might ignore it]
const PURPOSES = {
  verify: ['Verification code', 'Your verification code is', "If you didn't sign up for Hunter Study Spaces"],
  reset: ['Password reset code', 'Your password reset code is', "If you didn't ask to reset your password"],
};

// Returns true if the code was delivered, false if sending failed. Never throws, so a mail
// problem can't break signup: the user can ask for a new code with /api/auth/resend-code.
export function sendVerificationCode(email, code, minutesValid) {
  return sendCode('verify', email, code, minutesValid);
}

// Same as sendVerificationCode, for /api/auth/forgot-password
export function sendPasswordResetCode(email, code, minutesValid) {
  return sendCode('reset', email, code, minutesValid);
}

async function sendCode(purpose, email, code, minutesValid) {
  const [label, intro, ignoreIf] = PURPOSES[purpose];
  if (PROVIDER === 'console' || process.env.NODE_ENV !== 'production') {
    console.log(`[email] ${label} for ${email}: ${code}`);
  }
  if (PROVIDER === 'console') return true;

  const footer = `It expires in ${minutesValid} minutes. ${ignoreIf}, ignore this email.`;
  try {
    const message = {
      to: email,
      subject: `Your Hunter Study Spaces code: ${code}`,
      text: `${intro} ${code}\n\n${footer}`,
      html:
        `<p>${intro}</p>` +
        `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p>` +
        `<p>${footer}</p>`,
    };
    if (PROVIDER === 'gmail') await sendWithGmail(message);
    else await sendWithResend(message);
    return true;
  } catch (err) {
    console.error(`[email] Could not send the code to ${email}: ${err.message}`);
    return false;
  }
}

async function sendWithGmail(message) {
  transport ??= nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
  await transport.sendMail({
    from: process.env.EMAIL_FROM || `Hunter Study Spaces <${process.env.EMAIL_USER}>`,
    ...message,
  });
}

async function sendWithResend(message) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    }),
  });
  if (!response.ok) {
    throw new Error(`Resend API returned ${response.status}: ${await response.text()}`);
  }
}
