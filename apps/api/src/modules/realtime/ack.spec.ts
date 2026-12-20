import { AppError } from '../../common/errors.js';
import { isAckFn, replier, toErrorAck } from './ack.js';

describe('ack helpers', () => {
  it('recognizes a callback and ignores anything else', () => {
    expect(isAckFn(() => undefined)).toBe(true);
    expect(isAckFn(undefined)).toBe(false);
    expect(isAckFn({ ok: true })).toBe(false);
    expect(() => replier(undefined)({ ok: true })).not.toThrow();
  });

  it('calls the callback with the payload', () => {
    const received: unknown[] = [];
    replier((payload: unknown) => received.push(payload))({ ok: true });
    expect(received).toEqual([{ ok: true }]);
  });

  it('keeps the code and message of an AppError', () => {
    expect(toErrorAck(new AppError('NOT_JOINED', 'Join first'))).toEqual({
      ack: { ok: false, code: 'NOT_JOINED', message: 'Join first' },
      unexpected: false,
    });
  });

  it('hides the message of an unknown error and flags it', () => {
    expect(toErrorAck(new Error('password=hunter2'))).toEqual({
      ack: { ok: false, code: 'INTERNAL', message: 'Internal server error' },
      unexpected: true,
    });
  });
});
