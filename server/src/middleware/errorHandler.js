/**
 * One place that turns errors into JSON responses.
 *  - Our own input errors (SplitError, UpiError) carry status 400, and the
 *    message is safe to show the user.
 *  - Broken JSON in the request body -> 400.
 *  - Anything else is a bug: log it, and send a general message (never the
 *    stack trace) to the user.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large' });
  }
  if (err.name === 'ValidationError') {
    // Mongoose schema checks: show the first problem
    const first = Object.values(err.errors ?? {})[0];
    return res.status(400).json({ error: first?.message ?? 'Invalid data' });
  }
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }

  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side' });
}

export function notFound(req, res) {
  res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
}
