import { RoomQueue } from './room-queue.js';

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const flush = () => new Promise<void>((done) => setImmediate(done));

describe('RoomQueue', () => {
  it('runs the tasks of one room one at a time, in submission order', async () => {
    const queue = new RoomQueue();
    const gate = deferred();
    const started: number[] = [];

    const first = queue.run('r1', async () => {
      started.push(1);
      await gate.promise;
      return 'first';
    });
    const second = queue.run('r1', () => {
      started.push(2);
      return Promise.resolve('second');
    });

    await flush();
    expect(started).toEqual([1]);

    gate.resolve();
    expect(await Promise.all([first, second])).toEqual(['first', 'second']);
    expect(started).toEqual([1, 2]);
  });

  it('runs different rooms in parallel', async () => {
    const queue = new RoomQueue();
    const gate = deferred();
    const started: string[] = [];

    const a = queue.run('a', async () => {
      started.push('a');
      await gate.promise;
    });
    const b = queue.run('b', async () => {
      started.push('b');
      await gate.promise;
    });

    await flush();
    expect(started).toEqual(['a', 'b']);
    gate.resolve();
    await Promise.all([a, b]);
  });

  it('rejects the caller of a failing task and keeps going', async () => {
    const queue = new RoomQueue();
    const failing = queue.run('r1', () => Promise.reject(new Error('boom')));
    const next = queue.run('r1', () => Promise.resolve('still running'));

    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('still running');
  });

  it('releases the queue of a room once it is idle', async () => {
    const queue = new RoomQueue();
    await queue.run('r1', () => Promise.resolve(1));
    await queue.run('r2', () => Promise.resolve(2));
    await vi.waitFor(() => {
      expect(queue.activeQueues()).toBe(0);
    });
  });

  it('keeps the queue while it still has work', async () => {
    const queue = new RoomQueue();
    const gate = deferred();
    const pending = queue.run('r1', () => gate.promise);
    expect(queue.activeQueues()).toBe(1);
    gate.resolve();
    await pending;
  });

  it('loses no task submitted right as a queue goes idle', async () => {
    const queue = new RoomQueue();
    const executed: number[] = [];
    for (let n = 0; n < 200; n += 1) {
      await queue.run('r1', () => {
        executed.push(n);
        return Promise.resolve();
      });
    }
    expect(executed).toHaveLength(200);
    expect(executed).toEqual(Array.from({ length: 200 }, (_, n) => n));
  });
});
