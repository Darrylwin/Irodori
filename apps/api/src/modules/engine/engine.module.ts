import { Module } from '@nestjs/common';
import { EventBus } from './event-bus.js';
import { RoomEngine } from './room-engine.js';
import { RoomQueue } from './room-queue.js';

@Module({
  providers: [RoomEngine, RoomQueue, EventBus],
  exports: [RoomEngine, EventBus],
})
export class EngineModule {}
