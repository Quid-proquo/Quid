import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Admin } from '../auth/roles/roles.decorator';
import { RolesGuard } from '../auth/roles/roles.guard';
import { AuditRequestContext } from './audit.service';
import { AdminActionsService } from './admin-actions.service';

class BanUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

class DismissDisputeDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

class SetAnchorEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}

interface AuthenticatedRequest extends Request {
  user: { address: string };
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Admin()
export class AdminActionsController {
  constructor(private readonly actions: AdminActionsService) {}

  @Patch('users/:address/ban')
  banUser(
    @Param('address') address: string,
    @Body() dto: BanUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actions.banUser(
      req.user.address,
      address,
      dto.reason,
      this.context(req),
    );
  }

  @Delete('users/:address/ban')
  unbanUser(
    @Param('address') address: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actions.unbanUser(req.user.address, address, this.context(req));
  }

  @Post('disputes/:id/dismiss')
  dismissDispute(
    @Param('id') disputeId: string,
    @Body() dto: DismissDisputeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actions.dismissDispute(
      req.user.address,
      disputeId,
      dto.reason,
      this.context(req),
    );
  }

  @Patch('anchors/:domain')
  setAnchorEnabled(
    @Param('domain') domain: string,
    @Body() dto: SetAnchorEnabledDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.actions.setAnchorEnabled(
      req.user.address,
      domain,
      dto.enabled,
      this.context(req),
    );
  }

  private context(req: AuthenticatedRequest): AuditRequestContext {
    return {
      ip: req.ip,
      userAgent: req.get?.('user-agent') ?? undefined,
    };
  }
}
