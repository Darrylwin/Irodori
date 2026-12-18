import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { PuzzleDto } from '../../protocol/dto.js';
import {
  listPuzzlesQuerySchema,
  puzzleIdParamSchema,
} from '../../protocol/puzzles.schemas.js';
import type { ListPuzzlesQuery } from '../../protocol/puzzles.schemas.js';
import { PuzzlesService } from './puzzles.service.js';

@Controller('puzzles')
export class PuzzlesController {
  constructor(private readonly puzzles: PuzzlesService) {}

  @Get()
  async list(
    @Query(new ZodValidationPipe(listPuzzlesQuerySchema))
    query: ListPuzzlesQuery,
  ): Promise<{ items: PuzzleDto[] }> {
    return { items: await this.puzzles.list(query) };
  }

  @Get(':id')
  get(
    @Param('id', new ZodValidationPipe(puzzleIdParamSchema)) id: string,
  ): Promise<PuzzleDto> {
    return this.puzzles.get(id);
  }
}
