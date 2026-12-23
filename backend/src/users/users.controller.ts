import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@prisma/client';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UsersService } from './users.service';
import { AuditRequestContext } from '../audit/audit.service';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    address: string;
  };
}

/**
 * Issue #331: both routes are keyed off the address in the SEP-10 JWT, never
 * off a body field, so one signed-in wallet can only ever read or change its
 * own role.
 *
 * BE-079: email verification routes added.
 */
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  me(@Req() req: AuthenticatedRequest): Promise<User> {
    return this.usersService.getByAddress(req.user.address);
  }

  @Patch('me/role')
  updateRole(
    @Body() dto: UpdateUserRoleDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<User> {
    return this.usersService.setRole(
      req.user.address,
      dto.role,
      this.auditContext(req),
    );
  }

  private auditContext(req: AuthenticatedRequest): AuditRequestContext {
    return {
      ip: req.ip,
      userAgent: req.get?.('user-agent') ?? undefined,
    };
  }

  /**
   * BE-079: POST /api/users/me/email
   * Sets the email address and sends a verification code.
   */
  @Post('me/email')
  async addEmail(
    @Body() body: { email: string },
    @Req() req: AuthenticatedRequest,
  ): Promise<{ sent: boolean }> {
    return this.usersService.initiateEmailVerification(
      req.user.address,
      body.email,
    );
  }

  /**
   * BE-079: POST /api/users/me/email/verify
   * Verifies the email with the token sent in the previous step.
   */
  @Post('me/email/verify')
  async verifyEmail(
    @Body() body: { token: string },
    @Req() req: AuthenticatedRequest,
  ): Promise<{ verified: boolean }> {
    return this.usersService.verifyEmail(req.user.address, body.token);
  }
}
