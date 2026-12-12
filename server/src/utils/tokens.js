import crypto from 'node:crypto';

/** URL-safe random string. 8 bytes -> 11 characters (about 18 billion billion possibilities). */
export function randomToken(bytes) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Checks a token against a stored hash in constant time, so an attacker
 * can't learn anything from how long the check takes.
 */
export function tokenMatches(token, storedHash) {
  if (typeof token !== 'string' || !token || typeof storedHash !== 'string') return false;
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
