import { Injectable } from '@nestjs/common';
import PQueue from 'p-queue';

interface RoomEntry {
  queue: PQueue;
  /** Tasks queued or running. The entry is released when it reaches zero. */
  pending: number;
}

/**
 * One queue per room, one task at a time. This is what makes the order of seq,
 * the order of the stream and the order of the broadcast the same: every
 * command of a room, including appended events, goes through it.
 * A queue exists only while it has work: it is released as soon as it is idle.
 */
@Injectable()
export class RoomQueue {
  private readonly entries = new Map<string, RoomEntry>();

  /** A failing task rejects its caller only: the next task of the room still runs. */
  run<T>(roomId: string, task: () => Promise<T>): Promise<T> {
    const entry = this.entryFor(roomId);
    entry.pending += 1;
    return new Promise<T>((resolve, reject) => {
      void entry.queue.add(async () => {
        try {
          resolve(await task());
        } catch (error) {
          reject(error);
        } finally {
          // Counting and releasing happen in the same synchronous step: no task
          // can be submitted between the last decrement and the deletion.
          entry.pending -= 1;
          if (entry.pending === 0 && this.entries.get(roomId) === entry) {
            this.entries.delete(roomId);
          }
        }
      });
    });
  }

  /** Number of rooms that currently have work queued or running. */
  activeQueues(): number {
    return this.entries.size;
  }

  private entryFor(roomId: string): RoomEntry {
    const existing = this.entries.get(roomId);
    if (existing !== undefined) return existing;

    const entry: RoomEntry = {
      queue: new PQueue({ concurrency: 1 }),
      pending: 0,
    };
    this.entries.set(roomId, entry);
    return entry;
  }
}
