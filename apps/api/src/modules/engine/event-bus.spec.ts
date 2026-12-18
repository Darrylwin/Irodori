import type { EventDto } from '../../protocol/events.js';
import { EventBus, type RoomEventMessage } from './event-bus.js';

const event: EventDto = {
  v: 1,
  type: 'cells.painted',
  seq: 1,
  epoch: 0,
  participantId: 'p1',
  actionId: 'a1',
  occurredAt: 1,
  payload: { cells: [[1, 1]] },
};
const message: RoomEventMessage = { roomId: 'r1', event };

function createBus() {
  const logger = { setContext: vi.fn(), error: vi.fn() };
  return { bus: new EventBus(logger), logger };
}

describe('EventBus', () => {
  it('delivers each event to every subscriber, in subscription order', () => {
    const { bus } = createBus();
    const calls: string[] = [];
    bus.subscribe(() => {
      calls.push('first');
    });
    bus.subscribe(() => {
      calls.push('second');
    });
    bus.publish(message);
    expect(calls).toEqual(['first', 'second']);
  });

  it('passes the message as it is', () => {
    const { bus } = createBus();
    const received: RoomEventMessage[] = [];
    bus.subscribe((m) => {
      received.push(m);
    });
    bus.publish(message);
    expect(received).toEqual([message]);
  });

  it('isolates a failing subscriber and logs it', () => {
    const { bus, logger } = createBus();
    const calls: string[] = [];
    bus.subscribe(() => {
      throw new Error('boom');
    });
    bus.subscribe(() => {
      calls.push('healthy');
    });

    expect(() => {
      bus.publish(message);
    }).not.toThrow();
    expect(calls).toEqual(['healthy']);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'r1', seq: 1 }),
      'An event subscriber failed',
    );
  });

  it('stops delivering after unsubscribe', () => {
    const { bus } = createBus();
    const calls: number[] = [];
    const unsubscribe = bus.subscribe(() => {
      calls.push(1);
    });
    bus.publish(message);
    unsubscribe();
    bus.publish(message);
    expect(calls).toEqual([1]);
  });

  it('lets a subscriber unsubscribe during delivery without skipping the others', () => {
    const { bus } = createBus();
    const calls: string[] = [];
    const unsubscribe = bus.subscribe(() => {
      calls.push('once');
      unsubscribe();
    });
    bus.subscribe(() => {
      calls.push('always');
    });
    bus.publish(message);
    bus.publish(message);
    expect(calls).toEqual(['once', 'always', 'always']);
  });
});
