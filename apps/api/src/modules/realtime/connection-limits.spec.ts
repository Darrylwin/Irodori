import {
  ABUSE_LIMIT,
  ABUSE_WINDOW_MS,
  ConnectionLimits,
  SOCKET_LIMITS,
} from './connection-limits.js';

describe('ConnectionLimits', () => {
  it('gives each command its own burst', () => {
    const limits = new ConnectionLimits(0);
    for (let n = 0; n < SOCKET_LIMITS.undo.capacity; n += 1) {
      expect(limits.allow('undo', 0)).toBe(true);
    }
    expect(limits.allow('undo', 0)).toBe(false);
    expect(limits.allow('paint', 0)).toBe(true);
  });

  it('allows 5 joins, then makes the socket wait', () => {
    const limits = new ConnectionLimits(0);
    for (let n = 0; n < 5; n += 1) expect(limits.allow('join', 0)).toBe(true);
    expect(limits.allow('join', 0)).toBe(false);
    expect(limits.allow('join', 12_100)).toBe(true);
  });

  it('declares abuse above 20 refusals within 10 seconds only', () => {
    const limits = new ConnectionLimits(0);
    for (let n = 0; n < ABUSE_LIMIT; n += 1) {
      expect(limits.recordOverflow(n)).toBe(false);
    }
    expect(limits.recordOverflow(ABUSE_LIMIT)).toBe(true);
  });

  it('forgets the refusals that are older than the window', () => {
    const limits = new ConnectionLimits(0);
    for (let n = 0; n < ABUSE_LIMIT; n += 1) limits.recordOverflow(0);
    expect(limits.recordOverflow(ABUSE_WINDOW_MS)).toBe(false);
  });
});
