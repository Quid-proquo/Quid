import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const AUDIT_ACTIONS = [
  'approve',
  'reject',
  'ban',
  'dismiss',
  'unban',
  'webhook.create',
  'webhook.update',
  'webhook.delete',
  'webhook.rotate_secret',
  'anchor.admin',
  'role.change',
  'cashout.initiate',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditRequestContext {
  ip?: string;
  userAgent?: string;
}

export interface CreateAuditEntry {
  actor: string;
  action: AuditAction;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  context?: AuditRequestContext;
}

export interface AuditFilters {
  actor?: string;
  action?: string;
  cursor?: string;
}

const FIELD_ALLOWLISTS: Record<string, ReadonlySet<string>> = {
  submission: new Set([
    'id',
    'missionId',
    'hunterAddress',
    'status',
    'rejectionReason',
  ]),
  webhook: new Set([
    'id',
    'ownerAddress',
    'url',
    'events',
    'missionId',
    'active',
    'createdAt',
    'updatedAt',
  ]),
  user: new Set(['address', 'role', 'bannedAt', 'banReason']),
  cashout: new Set([
    'id',
    'hunterAddress',
    'amount',
    'asset',
    'status',
    'createdAt',
  ]),
  anchor: new Set([
    'domain',
    'name',
    'countries',
    'assets',
    'info',
    'healthy',
    'enabled',
    'lastCheckedAt',
  ]),
  dispute: new Set([
    'id',
    'submissionId',
    'raisedBy',
    'reason',
    'status',
    'resolution',
  ]),
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: CreateAuditEntry): Promise<void> {
    const data: Prisma.AuditEntryCreateInput = {
      actor: input.actor,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      ip: input.context?.ip,
      userAgent: input.context?.userAgent,
      ...(input.before === undefined
        ? {}
        : { before: this.redact(input.targetType, input.before) }),
      ...(input.after === undefined
        ? {}
        : { after: this.redact(input.targetType, input.after) }),
    };

    await this.prisma.auditEntry.create({ data });
  }

  async list(filters: AuditFilters): Promise<{
    items: Prisma.AuditEntryGetPayload<null>[];
    nextCursor: string | null;
  }> {
    const actor = filters.actor?.trim();
    const action = filters.action?.trim();
    const cursor = filters.cursor?.trim();

    if (cursor) {
      const exists = await this.prisma.auditEntry.findUnique({
        where: { id: cursor },
        select: { id: true },
      });
      if (!exists) throw new BadRequestException('Invalid audit cursor');
    }

    const rows = await this.prisma.auditEntry.findMany({
      where: {
        ...(actor ? { actor } : {}),
        ...(action ? { action } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 26,
    });

    const hasMore = rows.length > 25;
    const items = rows.slice(0, 25);
    return {
      items,
      nextCursor: hasMore ? (items[items.length - 1]?.id ?? null) : null,
    };
  }

  private redact(targetType: string, value: unknown): Prisma.InputJsonValue {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }

    const allowed = FIELD_ALLOWLISTS[targetType];
    if (!allowed) return {};

    const output: Record<string, Prisma.InputJsonValue> = {};
    for (const [key, fieldValue] of Object.entries(value)) {
      if (!allowed.has(key) || fieldValue === undefined) continue;
      if (targetType === 'webhook' && key === 'url') {
        const safeUrl = this.redactUrl(fieldValue);
        if (safeUrl !== undefined) output[key] = safeUrl;
        continue;
      }
      const normalized = this.toJsonValue(fieldValue);
      if (normalized !== undefined) output[key] = normalized;
    }
    return output;
  }

  private toJsonValue(value: unknown): Prisma.InputJsonValue | undefined {
    if (value === null) return undefined;
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      return value;
    }
    if (typeof value === 'bigint') return value.toString();
    if (value instanceof Date) return value.toISOString();
    if (
      typeof value === 'object' &&
      'toJSON' in value &&
      typeof value.toJSON === 'function'
    ) {
      return this.toJsonValue(value.toJSON());
    }
    if (Array.isArray(value)) {
      return value
        .map((entry) => this.toJsonValue(entry))
        .filter((entry): entry is Prisma.InputJsonValue => entry !== undefined);
    }
    if (typeof value === 'object') {
      const normalized: Record<string, Prisma.InputJsonValue> = {};
      for (const [key, entry] of Object.entries(value)) {
        if (
          /secret|token|password|credential|authorization|api.?key|signature/i.test(
            key,
          )
        ) {
          continue;
        }
        const child = this.toJsonValue(entry);
        if (child !== undefined) normalized[key] = child;
      }
      return normalized;
    }
    return undefined;
  }

  private redactUrl(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    try {
      const url = new URL(value);
      url.username = '';
      url.password = '';
      for (const key of [...url.searchParams.keys()]) {
        if (
          /secret|token|password|credential|authorization|api.?key|signature/i.test(
            key,
          )
        ) {
          url.searchParams.delete(key);
        }
      }
      url.hash = '';
      return url.toString();
    } catch {
      return '[redacted URL]';
    }
  }
}
