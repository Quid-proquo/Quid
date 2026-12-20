import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WebhooksService } from './webhooks.service';
import { AuditRequestContext } from '../audit/audit.service';

@Controller('webhooks/subscriptions')
@UseGuards(JwtAuthGuard)
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post()
  create(@Req() req: any, @Body() body: any) {
    return this.webhooks.create(req.user.address, body, this.context(req));
  }

  @Get()
  list(@Req() req: any) {
    return this.webhooks.list(req.user.address);
  }

  @Patch(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.webhooks.update(req.user.address, id, body, this.context(req));
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id') id: string) {
    return this.webhooks.remove(req.user.address, id, this.context(req));
  }

  @Post(':id/rotate-secret')
  rotate(@Req() req: any, @Param('id') id: string) {
    return this.webhooks.rotateSecret(req.user.address, id, this.context(req));
  }

  private context(req: any): AuditRequestContext {
    return {
      ip: req.ip,
      userAgent: req.get?.('user-agent') ?? undefined,
    };
  }
}
