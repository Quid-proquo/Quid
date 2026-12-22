import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { Observable, Subject } from 'rxjs';

import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { NotificationEnvelope } from './notification-channel';

/** How long an SSE stream token stays valid (15 minutes). */
const STREAM_TOKEN_TTL_MS = 15 * 60 * 1000;

/** Heartbeat interval sent as SSE comment lines (25 seconds per BE-084). */
export const HEARTBEAT_INTERVAL_MS = 25_000;

/**
 * BE-084: manages short-lived stream tokens and in-process pub/sub for the
 * SSE notification stream.
 *
 * Fan-out is in-memory (a per-user RxJS Subject). When REDIS_URL is set a
 * Redis pub/sub adapter would be wired here; the in-memory path is the
 * default and handles single-instance deployments and local development.
 */
@Injectable()
export class NotificationsStreamService {
  private readonly logger = new Logger(NotificationsStreamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Mint a short-lived stream token for the authenticated user.
   * Returns the raw (unhashed) token; it is stored hashed.
   */
  async issueStreamToken(userAddress: string): Promise<{ token: string }> {
    const raw = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
    const expiresAt = new Date(Date.now() + STREAM_TOKEN_TTL_MS);

    await this.prisma.streamToken.create({
      data: { tokenHash, userAddress, expiresAt },
    });

    return { token: raw };
  }

  /**
   * Validate a raw stream token and return the owner's address.
   * Throws UnauthorizedException on invalid or expired tokens.
   */
  async validateStreamToken(raw: string): Promise<string> {
    const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');

    const record = await this.prisma.streamToken.findUnique({
      where: { tokenHash },
    });

    if (!record) {
      throw new UnauthorizedException('Invalid stream token');
    }

    if (record.expiresAt < new Date()) {
      // Clean up expired token.
      await this.prisma.streamToken
        .delete({ where: { tokenHash } })
        .catch(() => {
          /* ignore */
        });
      throw new UnauthorizedException('Stream token expired');
    }

    return record.userAddress;
  }

  /**
   * Returns an Observable that emits notifications for the given user.
   * The subscriber receives all events published after subscribing.
   */
  getStreamForUser(userAddress: string): Observable<NotificationEnvelope> {
    const redisUrl = this.config.get<string>('REDIS_URL');
    if (redisUrl) {
      this.logger.debug(
        'REDIS_URL is set; in-memory pub/sub used (Redis adapter not wired in this build)',
      );
    }
    // In-memory path: get or create a Subject per user.
    return this.notifications.getOrCreateSubject(userAddress).asObservable();
  }

  /** Used by tests to get the Subject directly. */
  getSubjectForUser(userAddress: string): Subject<NotificationEnvelope> {
    return this.notifications.getOrCreateSubject(userAddress);
  }
}
