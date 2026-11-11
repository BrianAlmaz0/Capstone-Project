import { AUTH_REQUIRED, readUserFromRequest } from './requireAuth.js';
import { toObjectId } from '../utils.js';

// Tokens aren't checked against the database, so a deleted account's token keeps working until
// it expires (up to a day). That is harmless for reads, but a write would store new check-ins,
// plans, likes or reports under the deleted account's real id, which nothing would anonymize.
// So every write that carries a valid token first checks that its account still exists.
// Writes without a token, or with a bad one, are left to the routes (requireAuth answers them).
export default function rejectDeletedAccounts(users) {
  return async (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const user = readUserFromRequest(req);
    if (!user) return next();
    const _id = toObjectId(user.userId);
    if (_id && (await users.countDocuments({ _id }, { limit: 1 })) > 0) return next();
    res.status(401).json({ error: 'This account no longer exists.', code: AUTH_REQUIRED });
  };
}
