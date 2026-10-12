// Sends emails to users.
//
// EMAIL_PROVIDER in .env picks how:
//   console (default)  only prints the code in the server terminal. Used for local testing and npm test.
//   gmail              sends a real email through Gmail. Needs EMAIL_USER (the Gmail address) and
//                      EMAIL_PASS (a Google App Password, not the account password).
//
// The code is also printed in the terminal unless NODE_ENV=production, so it stays out of server logs.
import nodemailer from 'nodemailer';

const PROVIDERS = ['console', 'gmail'];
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
  console.log(`Email: ${PROVIDER}`);
}

// Returns true if the code was delivered, false if sending failed. Never throws, so a mail
// problem can't break signup: the user can ask for a new code with /api/auth/resend-code.
export async function sendVerificationCode(email, code, minutesValid) {
  if (PROVIDER === 'console' || process.env.NODE_ENV !== 'production') {
    console.log(`[email] Verification code for ${email}: ${code}`);
  }
  if (PROVIDER === 'console') return true;

  try {
    await sendWithGmail({
      to: email,
      subject: `Your Hunter Study Spaces code: ${code}`,
      text:
        `Your verification code is ${code}\n\n` +
        `It expires in ${minutesValid} minutes. If you didn't sign up for Hunter Study Spaces, ignore this email.`,
      html:
        `<p>Your verification code is</p>` +
        `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p>` +
        `<p>It expires in ${minutesValid} minutes. If you didn't sign up for Hunter Study Spaces, ignore this email.</p>`,
    });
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
