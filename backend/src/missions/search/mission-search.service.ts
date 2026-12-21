import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  paginate,
  type CursorPayload,
  type PageDto,
} from '../../common/pagination/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import {
  MissionSearchSort,
  SearchMissionsQueryDto,
} from './search-missions-query.dto';

const DOC = Prisma.sql`(
  setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('english', coalesce("ai_summary", '')), 'B') ||
  setweight(to_tsvector('english', coalesce("metadata"->>'tags', '')), 'C')
)`;

const LIST_INCLUDE = {
  owner: { select: { address: true, displayName: true } },
  _count: { select: { submissions: true } },
} as const;

interface SearchRow {
  id: string;
  sortKey: string | Date | number;
}

interface SearchPageItem {
  id: string;
  sortKey: string;
  mission: unknown;
}

@Injectable()
export class MissionSearchService {
  constructor(private readonly prisma: PrismaService) {}

  buildQuery(
    dto: SearchMissionsQueryDto,
    take = dto.limit ?? 21,
    after: CursorPayload | null = null,
  ): Prisma.Sql {
    const q = dto.q?.trim();
    const where: Prisma.Sql[] = [];
    const tsq = q ? Prisma.sql`websearch_to_tsquery('english', ${q})` : null;

    if (tsq) where.push(Prisma.sql`${DOC} @@ ${tsq}`);
    if (dto.category?.trim()) {
      where.push(
        Prisma.sql`"metadata"->>'category' = ${dto.category.trim()}`,
      );
    }
    if (dto.token?.trim()) {
      where.push(Prisma.sql`"reward_token" = ${dto.token.trim()}`);
    }
    if (dto.status) where.push(Prisma.sql`"status"::text = ${dto.status}`);
    if (dto.minReward) {
      where.push(
        Prisma.sql`"reward_amount"::numeric >= ${dto.minReward}::numeric`,
      );
    }
    if (dto.maxReward) {
      where.push(
        Prisma.sql`"reward_amount"::numeric <= ${dto.maxReward}::numeric`,
      );
    }
    if (dto.network?.trim()) {
      where.push(
        Prisma.sql`"metadata"->>'network' = ${dto.network.trim()}`,
      );
    }
    if (dto.requiresProof !== undefined) {
      where.push(
        Prisma.sql`coalesce("metadata"->>'requiresProof', 'false') = ${String(dto.requiresProof)}`,
      );
    }
    if (dto.tags?.length) {
      where.push(Prisma.sql`"metadata"->'tags' ?| ${dto.tags}::text[]`);
    }

    const sort =
      dto.sort ??
      (q ? MissionSearchSort.RELEVANCE : MissionSearchSort.NEWEST);
    const usesRank = sort === MissionSearchSort.RELEVANCE && Boolean(tsq);
    const usesReward = sort === MissionSearchSort.REWARD;
    const direction =
      sort === MissionSearchSort.OLDEST ? Prisma.raw('ASC') : Prisma.raw('DESC');
    const sortExpression = usesRank
      ? Prisma.sql`ts_rank_cd(${DOC}, ${tsq})`
      : usesReward
        ? Prisma.sql`"reward_amount"::numeric`
        : Prisma.sql`"created_at"`;

    if (after) {
      let cursorValue: Prisma.Sql;
      if (usesRank || usesReward) {
        if (!Number.isFinite(Number(after.sortKey))) {
          throw new BadRequestException('Invalid pagination cursor');
        }
        cursorValue = Prisma.sql`${after.sortKey}::numeric`;
      } else {
        const date = new Date(after.sortKey);
        if (Number.isNaN(date.getTime())) {
          throw new BadRequestException('Invalid pagination cursor');
        }
        cursorValue = Prisma.sql`${date}`;
      }

      const comparison = sort === MissionSearchSort.OLDEST
        ? Prisma.raw('>')
        : Prisma.raw('<');
      where.push(
        Prisma.sql`(${sortExpression} ${comparison} ${cursorValue} OR (${sortExpression} = ${cursorValue} AND "id" ${comparison} ${after.id}))`,
      );
    }

    const whereSql = where.length
      ? Prisma.sql`WHERE ${Prisma.join(where, ' AND ')}`
      : Prisma.empty;

    return Prisma.sql`SELECT "id", ${sortExpression} AS "sortKey"
      FROM "missions"
      ${whereSql}
      ORDER BY ${sortExpression} ${direction}, "id" ${direction}
      LIMIT ${take}`;
  }

  async search(dto: SearchMissionsQueryDto): Promise<PageDto<unknown>> {
    const page = await paginate<SearchPageItem>(
      dto,
      (row) => row.sortKey,
      async ({ take, after }) => {
        const rows = await this.prisma.$queryRaw<SearchRow[]>(
          this.buildQuery(dto, take, after),
        );
        if (rows.length === 0) return [];

        const missions = await this.prisma.mission.findMany({
          where: { id: { in: rows.map((row) => row.id) } },
          include: LIST_INCLUDE,
        });
        const byId = new Map(missions.map((mission) => [mission.id, mission]));

        return rows.flatMap((row) => {
          const mission = byId.get(row.id);
          return mission
            ? [{ id: row.id, sortKey: String(row.sortKey), mission }]
            : [];
        });
      },
    );

    return {
      ...page,
      items: page.items.map(({ mission }) => mission),
    };
  }
}
