// Last stop for errors from any route. Without it, Express sends an HTML page with the stack
// trace, which leaks server internals and breaks the frontend (it expects JSON).
export default function errorHandler(err, req, res, next) {
  // Part of the response is already sent, so only Express can close the connection cleanly
  if (res.headersSent) {
    return next(err);
  }

  // Set by express.json() when it rejects the request body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body must be valid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request body is too large.' });
  }

  // The details stay in the server log. Students only get a generic message.
  console.error(`${req.method} ${req.path} failed:`, err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
