import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PuzzleDto } from '../../protocol/dto.js';
import type { ListPuzzlesQuery } from '../../protocol/puzzles.schemas.js';
import { toPuzzleDto } from './puzzle.mapper.js';

/** One query per route: the palette comes with the puzzle, sorted by number. */
const WITH_PALETTE = {
  colors: { orderBy: { number: 'asc' } },
} satisfies Prisma.PuzzleInclude;

/** Read-only access to the published catalogue. */
@Injectable()
export class PuzzlesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Published puzzles only, in a deterministic order, without pagination. */
  async list(filters: ListPuzzlesQuery): Promise<PuzzleDto[]> {
    const rows = await this.prisma.puzzle.findMany({
      where: {
        status: 'PUBLISHED',
        ...(filters.difficulty === undefined
          ? {}
          : { difficulty: filters.difficulty }),
        ...(filters.tag === undefined ? {} : { tags: { has: filters.tag } }),
      },
      include: WITH_PALETTE,
      orderBy: [
        { difficulty: 'asc' },
        { title: 'asc' },
        { slug: 'asc' },
        { version: 'asc' },
      ],
    });
    return rows.map(toPuzzleDto);
  }

  // ASSUMPTION: an unknown puzzle and a puzzle that is not PUBLISHED (DRAFT or
  // RETIRED) get the same NOT_FOUND answer, so the catalogue cannot be probed.
  async get(id: string): Promise<PuzzleDto> {
    const row = await this.prisma.puzzle.findFirst({
      where: { id, status: 'PUBLISHED' },
      include: WITH_PALETTE,
    });
    if (row === null) {
      throw new AppError('NOT_FOUND', 'The puzzle does not exist');
    }
    return toPuzzleDto(row);
  }
}
