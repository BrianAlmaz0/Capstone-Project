import { AUTH_REQUIRED, readUserFromRequest } from './requireAuth.js';
import { toObjectId } from '../utils.js';

// Every request carrying a valid token checks that its account still exists and is active. This
// makes deletion, suspension and restoration take effect immediately instead of waiting for the
// one-day token to expire. Requests without a usable token are left to each route's auth policy.
export default function rejectDeletedAccounts(users) {
  return async (req, res, next) => {
    const user = readUserFromRequest(req);
    if (!user) return next();
    const _id = toObjectId(user.userId);
    const account = _id && await users.findOne({ _id }, { projection: { status: 1 } });
    if (account && account.status !== 'suspended') return next();
    res.status(401).json({ error: 'This account is no longer active.', code: AUTH_REQUIRED });
  };
}
