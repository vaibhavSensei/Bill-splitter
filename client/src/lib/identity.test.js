import { describe, it, expect } from 'vitest';
import { shareIdFromPath } from './identity.js';

describe('shareIdFromPath', () => {
  it('reads the share id from /b/<id>', () => {
    expect(shareIdFromPath('/b/x7Kp2mQaB1c')).toBe('x7Kp2mQaB1c');
    expect(shareIdFromPath('/b/x7Kp2mQaB1c/')).toBe('x7Kp2mQaB1c');
    expect(shareIdFromPath('/b/abc-_123')).toBe('abc-_123');
  });

  it('returns null for every other page', () => {
    for (const p of ['/', '/b/', '/b/short', '/x/x7Kp2mQaB1c', '/b/has space1', '/b/a/b/c'])
      expect(shareIdFromPath(p)).toBeNull();
  });
});
