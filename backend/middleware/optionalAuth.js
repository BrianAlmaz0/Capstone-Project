import { readUserFromRequest } from './requireAuth.js';

// For public routes that show a bit more to logged-in users. Sets req.user = { userId, email }
// when there is a valid Bearer token. Otherwise carries on without req.user and never replies
// with an error, so a reader with an expired token still gets the public view.
export default function optionalAuth(req, res, next) {
  const user = readUserFromRequest(req);
  if (user) req.user = user;
  next();
}
