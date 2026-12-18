import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { AppendableEventType } from '../../protocol/events.js';
import { RoomEngine } from '../engine/room-engine.js';

export interface PendingEvent {
  type: AppendableEventType;
  participantId: string | null;
  payload: Record<string, unknown>;
}

/**
 * Appends the events of a change that PostgreSQL already committed. The
 * database is the truth and these events are informative, so a failure is
 * logged and never turns a committed change into an error for the caller.
 */
@Injectable()
export class RoomEventPublisher {
  constructor(
    private readonly engine: RoomEngine,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RoomEventPublisher.name);
  }

  /** One after the other: the order of the events is the order of the list. */
  async publish(
    roomId: string,
    events: readonly PendingEvent[],
  ): Promise<void> {
    for (const event of events) {
      try {
        await this.engine.append(
          roomId,
          event.type,
          event.participantId,
          event.payload,
        );
      } catch (err) {
        this.logger.warn(
          { err, roomId, type: event.type },
          'Could not append a room event',
        );
      }
    }
  }
}
