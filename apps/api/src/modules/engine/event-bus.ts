import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { EventDto } from '../../protocol/events.js';

export interface RoomEventMessage {
  roomId: string;
  event: EventDto;
}

/** Subscribers are synchronous: they hand the event over (to Socket.IO, a bot) and return. */
export type EventSubscriber = (message: RoomEventMessage) => void;

export interface BusLogger {
  setContext(context: string): void;
  error(details: object, message: string): void;
}

/**
 * In-process publication of the events that the engine sequenced. A failing
 * subscriber is logged and never interrupts the engine or the other subscribers.
 */
@Injectable()
export class EventBus {
  private readonly subscribers = new Set<EventSubscriber>();

  constructor(@Inject(PinoLogger) private readonly logger: BusLogger) {
    this.logger.setContext(EventBus.name);
  }

  /** Returns the function that removes the subscription. */
  subscribe(subscriber: EventSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  publish(message: RoomEventMessage): void {
    // A copy: a subscriber may unsubscribe while the event is delivered.
    for (const subscriber of Array.from(this.subscribers)) {
      try {
        subscriber(message);
      } catch (err) {
        this.logger.error(
          { err, roomId: message.roomId, seq: message.event.seq },
          'An event subscriber failed',
        );
      }
    }
  }
}
