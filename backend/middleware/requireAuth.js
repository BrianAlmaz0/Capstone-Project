import jwt from 'jsonwebtoken';

// Only lets the request through if it has a valid `Authorization: Bearer <token>` header.
// On success, sets req.user = { userId, email }.
export default function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Not logged in' });
  }
  try {
    const { userId, email } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = { userId, email };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
