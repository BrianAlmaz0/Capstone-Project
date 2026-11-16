// The moderator emails from MODERATOR_EMAILS (comma-separated), trimmed and lowercased.
// Read on every call (it's a tiny string) so there is no startup caching. The variable is set
// in backend/.env, which is loaded at startup, so changing it needs a backend restart.
export function moderatorEmails() {
  return new Set(
    (process.env.MODERATOR_EMAILS || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

// True if the logged-in user (req.user, set by requireAuth) is a moderator
export function isModerator(req) {
  const email = req.user?.email?.toLowerCase();
  return Boolean(email) && moderatorEmails().has(email);
}

// True once at least one moderator is configured
export function moderationEnabled() {
  return moderatorEmails().size > 0;
}

// Only lets moderators through. Must run after requireAuth, which sets req.user.
// Moderators are also the admins for the upcoming admin routes (check-in data).
export default function requireModerator(req, res, next) {
  if (!isModerator(req)) {
    return res.status(403).json({ error: 'Moderator access required.' });
  }
  next();
}
