import jwt from 'jsonwebtoken';

// The token from an `Authorization: Bearer <token>` header, or null if there isn't one
export function getBearerToken(req) {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

// Returns { userId, email } for a request with a valid Bearer token (HS256 only).
// Returns null if the header is missing or malformed, or the token is invalid or expired.
export function readUserFromRequest(req) {
  const token = getBearerToken(req);
  if (!token) return null;
  try {
    const { userId, email } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    return { userId, email };
  } catch {
    return null;
  }
}

// Sent with every 401 that means "this login no longer works", so the frontend can log the
// student out. A wrong password is also a 401, but without this code.
export const AUTH_REQUIRED = 'AUTH_REQUIRED';

// Only lets the request through if it has a valid `Authorization: Bearer <token>` header.
// On success, sets req.user = { userId, email }.
export default function requireAuth(req, res, next) {
  if (!getBearerToken(req)) {
    return res.status(401).json({ error: 'Not logged in', code: AUTH_REQUIRED });
  }
  const user = readUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired token', code: AUTH_REQUIRED });
  }
  req.user = user;
  next();
}
