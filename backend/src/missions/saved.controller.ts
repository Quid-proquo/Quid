import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SavedMissionsService } from './saved-missions.service';

interface AuthenticatedRequest extends Request {
  user: { userId: string; address: string };
}

/**
 * FE-042: a hunter's saved missions. Always scoped to the authenticated
 * wallet; there is no way to read or change another wallet's list.
 *
 * - GET    /saved-missions              list, newest first
 * - PUT    /saved-missions/:missionId   save (idempotent)
 * - DELETE /saved-missions/:missionId   unsave (idempotent)
 */
@Controller('saved-missions')
@UseGuards(JwtAuthGuard)
export class SavedMissionsController {
  constructor(private readonly saved: SavedMissionsService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.saved.list(req.user.address);
  }

  @Put(':missionId')
  @HttpCode(200)
  save(
    @Req() req: AuthenticatedRequest,
    @Param('missionId') missionId: string,
  ) {
    return this.saved.save(req.user.address, missionId);
  }

  @Delete(':missionId')
  @HttpCode(200)
  unsave(
    @Req() req: AuthenticatedRequest,
    @Param('missionId') missionId: string,
  ) {
    return this.saved.unsave(req.user.address, missionId);
  }
}
