import { Module } from '@nestjs/common';
import { EngineModule } from '../engine/engine.module.js';
import { JournalFlusher } from './journal-flusher.js';
import { JournalLifecycle } from './journal-lifecycle.js';
import { JournalReader } from './journal-reader.js';
import { RebuildService } from './rebuild.service.js';
import { RedisRunGuard } from './redis-run-guard.js';

@Module({
  imports: [EngineModule],
  providers: [
    JournalReader,
    JournalFlusher,
    RebuildService,
    RedisRunGuard,
    JournalLifecycle,
  ],
  exports: [JournalFlusher, JournalReader, RebuildService, RedisRunGuard],
})
export class JournalModule {}
