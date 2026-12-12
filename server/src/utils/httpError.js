/** An error with an HTTP status. 4xx messages are shown to the user as they are. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Express 4 doesn't catch errors from async handlers by itself; this passes them on to next(). */
export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
