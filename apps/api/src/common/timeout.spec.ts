import { withTimeout } from './timeout.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('withTimeout', () => {
  it('returns the value of a promise that settles in time', async () => {
    await expect(withTimeout(Promise.resolve(42), 100, 'db')).resolves.toBe(42);
  });

  it('rejects once the delay has elapsed', async () => {
    vi.useFakeTimers();
    const pending = withTimeout(new Promise<never>(() => {}), 100, 'db');
    const assertion = expect(pending).rejects.toThrow(
      'db timed out after 100 ms',
    );
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
  });

  it('propagates the rejection of the wrapped promise', async () => {
    await expect(
      withTimeout(Promise.reject(new Error('down')), 100, 'db'),
    ).rejects.toThrow('down');
  });
});
