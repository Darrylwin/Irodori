import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { TimelapseDto } from '../../protocol/dto.js';
import {
  type EventDto,
  isDrawingEvent,
  toEventDto,
} from '../../protocol/events.js';
import {
  MAX_TIMELAPSE_EVENTS,
  type TimelapseQuery,
} from '../../protocol/rooms.schemas.js';
import { JournalReader } from '../journal/journal-reader.js';

/** The drawing events of a closed room, page by page, for the replay. `prev` never leaves the journal. */
@Injectable()
export class RoomTimelapseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reader: JournalReader,
  ) {}

  async read(roomId: string, query: TimelapseQuery): Promise<TimelapseDto> {
    const room = await this.prisma.room.findUniqueOrThrow({
      where: { id: roomId },
      select: { status: true, journalPurgedAt: true },
    });
    if (room.status === 'ACTIVE') {
      throw new AppError('ROOM_NOT_CLOSED', 'The room is still being played');
    }
    if (room.journalPurgedAt !== null) {
      throw new AppError(
        'JOURNAL_PURGED',
        'The journal of this room was deleted',
      );
    }

    const afterSeq = query.afterSeq ?? 0;
    const limit = query.limit ?? MAX_TIMELAPSE_EVENTS;
    const events: EventDto[] = [];
    let lastSeq = afterSeq;

    for await (const page of this.reader.pages(roomId, { afterSeq })) {
      for (const event of page) {
        if (!isDrawingEvent(event.type)) continue;
        // One more drawing event exists after the page: tell where to resume.
        if (events.length === limit) return { events, nextSeq: lastSeq };
        events.push(toEventDto(event));
        lastSeq = event.seq;
      }
    }
    return { events, nextSeq: null };
  }
}
