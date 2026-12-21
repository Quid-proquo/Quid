import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CursorPageQueryDto } from '../common/pagination/pagination';
import { NotificationsService } from './notifications.service';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    address: string;
  };
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @UseGuards(JwtAuthGuard)
  @Get('me')
  list(
    @Req() req: AuthenticatedRequest,
    @Query() query: CursorPageQueryDto,
  ) {
    return this.notifications.listForRecipient(req.user.address, query);
  }
}
