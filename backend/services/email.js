// Sends emails to users.
// so the signup flow can be tested with curl. A real provider (Resend, Gmail) goes here later.

export async function sendVerificationCode(email, code) {
  console.log(`[email] Verification code for ${email}: ${code}`);
}
