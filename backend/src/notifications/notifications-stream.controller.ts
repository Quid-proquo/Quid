import {
  Controller,
  MessageEvent,
  Post,
  Query,
  Req,
  Res,
  Sse,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, interval, merge } from 'rxjs';
import { map, takeUntil } from 'rxjs/operators';
import { Subject } from 'rxjs';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  NotificationsStreamService,
  HEARTBEAT_INTERVAL_MS,
} from './notifications-stream.service';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    address: string;
  };
}

/**
 * BE-084: SSE notification stream.
 *
 * POST /api/notifications/stream-token  – issues a short-lived stream token.
 * GET  /api/notifications/stream        – the SSE endpoint, auth'd via ?token=.
 *
 * EventSource cannot send Authorization headers, so we use a short-lived
 * query-parameter token minted by the authenticated POST endpoint.
 */
@Controller('notifications')
export class NotificationsStreamController {
  constructor(private readonly streamService: NotificationsStreamService) {}

  /**
   * POST /api/notifications/stream-token
   * Issues a short-lived token the client passes to the SSE endpoint.
   */
  @Post('stream-token')
  @UseGuards(JwtAuthGuard)
  async issueStreamToken(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ token: string }> {
    return this.streamService.issueStreamToken(req.user.address);
  }

  /**
   * GET /api/notifications/stream?token=<raw>
   * Server-Sent Events stream. Authenticates via the stream token.
   * Sends a heartbeat comment every 25 s and closes when the token expires.
   */
  @Sse('stream')
  async stream(
    @Query('token') rawToken: string,
    @Res() res: Response,
  ): Promise<Observable<MessageEvent>> {
    if (!rawToken) {
      throw new UnauthorizedException('stream token is required');
    }

    let userAddress: string;
    try {
      userAddress = await this.streamService.validateStreamToken(rawToken);
    } catch {
      throw new UnauthorizedException('Invalid or expired stream token');
    }

    const done$ = new Subject<void>();

    // Close the stream when the client disconnects.
    (res as unknown as { on: (e: string, cb: () => void) => void }).on(
      'close',
      () => {
        done$.next();
        done$.complete();
      },
    );

    const notifications$ = this.streamService
      .getStreamForUser(userAddress)
      .pipe(
        takeUntil(done$),
        map((envelope): MessageEvent => ({
          data: envelope,
          type: 'notification',
          id: envelope.notificationId,
        })),
      );

    // Heartbeat: send a comment every 25 s to keep the connection alive.
    const heartbeat$ = interval(HEARTBEAT_INTERVAL_MS).pipe(
      takeUntil(done$),
      map((): MessageEvent => ({
        data: ':heartbeat',
        type: 'heartbeat',
      })),
    );

    return merge(notifications$, heartbeat$);
  }
}
