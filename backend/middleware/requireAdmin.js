import { AUTH_REQUIRED, readUserFromRequest } from './requireAuth.js';
import { toObjectId } from '../utils.js';

// Admin privileges are always read from MongoDB. They are deliberately not copied into the
// one-day JWT, so suspending or demoting an administrator takes effect on their next request.
export default function requireAdmin(users) {
  return async (req, res, next) => {
    const identity = readUserFromRequest(req);
    if (!identity) {
      return res.status(401).json({ error: 'Not logged in', code: AUTH_REQUIRED });
    }
    const _id = toObjectId(identity.userId);
    const user = _id && await users.findOne(
      { _id },
      { projection: { email: 1, name: 1, role: 1, status: 1 } },
    );
    if (!user || user.status === 'suspended') {
      return res.status(401).json({ error: 'This account is not active.', code: AUTH_REQUIRED });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator access required.' });
    }
    req.user = { ...identity, role: 'admin', name: user.name };
    next();
  };
}
