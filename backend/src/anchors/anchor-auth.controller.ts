import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AnchorAuthService } from './anchor-auth.service';

interface AuthenticatedRequest extends Request {
  user: { address: string };
}

@Controller('anchors')
export class AnchorAuthController {
  constructor(private readonly auth: AnchorAuthService) {}

  @Post(':domain/auth/challenge')
  @UseGuards(JwtAuthGuard)
  challenge(@Param('domain') domain: string, @Req() req: AuthenticatedRequest) {
    return this.auth.challenge(domain, req.user.address);
  }

  @Post(':domain/auth/token')
  @UseGuards(JwtAuthGuard)
  token(
    @Param('domain') domain: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: { signedXdr: string },
  ) {
    return this.auth.exchangeToken(domain, req.user.address, body.signedXdr);
  }
}
