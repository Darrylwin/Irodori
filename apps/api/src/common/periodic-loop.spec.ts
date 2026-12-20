import { PeriodicLoop } from './periodic-loop.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('PeriodicLoop', () => {
  it('never runs two passes at once and waits for the running pass when it stops', async () => {
    vi.useFakeTimers();
    let running = 0;
    let most = 0;
    let runs = 0;
    const loop = new PeriodicLoop(
      async () => {
        running += 1;
        runs += 1;
        most = Math.max(most, running);
        await new Promise<void>((done) => setTimeout(done, 30));
        running -= 1;
      },
      10,
      () => {},
    );

    loop.start();
    await vi.advanceTimersByTimeAsync(200);
    const stopping = loop.stop();
    await vi.advanceTimersByTimeAsync(100);
    await stopping;

    expect(runs).toBeGreaterThan(2);
    expect(most).toBe(1);
    expect(running).toBe(0);
    const before = runs;
    await vi.advanceTimersByTimeAsync(200);
    expect(runs).toBe(before);
  });

  it('reports an error and keeps going', async () => {
    vi.useFakeTimers();
    const errors: unknown[] = [];
    let runs = 0;
    const loop = new PeriodicLoop(
      () => {
        runs += 1;
        return Promise.reject(new Error('boom'));
      },
      10,
      (error) => errors.push(error),
    );

    loop.start();
    await vi.advanceTimersByTimeAsync(55);
    await loop.stop();

    expect(runs).toBeGreaterThan(2);
    expect(errors).toHaveLength(runs);
  });
});
