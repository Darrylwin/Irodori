import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { parseStoredEvent, type StoredEvent } from '../../protocol/events.js';

const DEFAULT_PAGE_SIZE = 1_000;

export interface ReadOptions {
  /** Events with seq greater than this one. Default 0. */
  afterSeq?: number;
  /** Events with seq up to this one, included. Default: no upper bound. */
  upToSeq?: number;
  pageSize?: number;
}

/** Reads the journal of PostgreSQL by ranges of seq, page by page. */
@Injectable()
export class JournalReader {
  constructor(private readonly prisma: PrismaService) {}

  async *pages(
    roomId: string,
    options: ReadOptions = {},
  ): AsyncGenerator<StoredEvent[]> {
    const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
    let cursor = options.afterSeq ?? 0;

    for (;;) {
      const rows = await this.prisma.roomEvent.findMany({
        where: {
          roomId,
          seq:
            options.upToSeq === undefined
              ? { gt: cursor }
              : { gt: cursor, lte: options.upToSeq },
        },
        orderBy: { seq: 'asc' },
        take: pageSize,
      });
      const last = rows.at(-1);
      if (last === undefined) return;

      yield rows.map((row) =>
        parseStoredEvent({
          seq: row.seq,
          epoch: row.epoch,
          type: row.type,
          participantId: row.participantId,
          actionId: row.actionId,
          occurredAt: row.occurredAt.getTime(),
          payload: row.payload,
        }),
      );
      if (rows.length < pageSize) return;
      cursor = last.seq;
    }
  }
}
