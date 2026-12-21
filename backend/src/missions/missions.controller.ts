import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { Request } from 'express';
import { MissionsService } from './missions.service';
import { ListMissionsQueryDto } from './dto/list-missions-query.dto';
import { SaveDraftDto } from './dto/save-draft.dto';
import { RejectSubmissionDto } from './dto/reject-submission.dto';
import { PublishDraftDto } from './dto/publish-draft.dto';
import { AttachMissionDto } from './dto/attach-mission.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Prisma } from '@prisma/client';
import { AuditRequestContext } from '../audit/audit.service';
import { MissionSearchService } from './search/mission-search.service';
import { SearchMissionsQueryDto } from './search/search-missions-query.dto';
import { CursorPageQueryDto } from '../common/pagination/pagination';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    address: string;
  };
}

@Controller('missions')
export class MissionsController {
  constructor(
    private readonly missionsService: MissionsService,
    private readonly missionSearchService: MissionSearchService,
  ) {}

  @Get()
  list(@Query() query: ListMissionsQueryDto): Promise<unknown> {
    return this.missionsService.listPublicMissions(query);
  }

  @Get('search')
  search(@Query() query: SearchMissionsQueryDto): Promise<unknown> {
    return this.missionSearchService.search(query);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: AuthenticatedRequest): Promise<unknown> {
    return this.missionsService.getMyMissions(req.user.address);
  }

  @UseGuards(JwtAuthGuard)
  @Get('drafts/me')
  getLatestDraft(
    @Req() req: AuthenticatedRequest,
  ): Promise<Prisma.MissionDraftGetPayload<null>> {
    return this.missionsService.getLatestDraft(req.user.address);
  }

  // Declared before ':id' so the static segment is not swallowed by the
  // parametrised route.
  @Get('on-chain/:onChainId')
  detailByOnChainId(@Param('onChainId') onChainId: string): Promise<unknown> {
    return this.missionsService.getMissionByOnChainId(onChainId);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<unknown> {
    return this.missionsService.getMission(id);
  }

  @Get(':id/submissions')
  @UseGuards(JwtAuthGuard)
  submissions(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Query() query: CursorPageQueryDto,
  ): Promise<unknown> {
    return this.missionsService.getMissionSubmissions(
      id,
      req.user.address,
      query,
    );
  }

  @Post(':missionId/submissions/:id/approve')
  @UseGuards(JwtAuthGuard)
  approveSubmission(
    @Param('missionId') missionId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<unknown> {
    return this.missionsService.approveSubmission(
      missionId,
      id,
      req.user.address,
      this.auditContext(req),
    );
  }

  @Post(':missionId/submissions/:id/reject')
  @UseGuards(JwtAuthGuard)
  rejectSubmission(
    @Param('missionId') missionId: string,
    @Param('id') id: string,
    @Body() dto: RejectSubmissionDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<unknown> {
    return this.missionsService.rejectSubmission(
      missionId,
      id,
      req.user.address,
      dto.reason,
      this.auditContext(req),
    );
  }

  private auditContext(req: AuthenticatedRequest): AuditRequestContext {
    return {
      ip: req.ip,
      userAgent: req.get?.('user-agent') ?? undefined,
    };
  }

  @Post('drafts')
  @UseGuards(JwtAuthGuard)
  saveDraft(
    @Body() dto: SaveDraftDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<Prisma.MissionDraftGetPayload<null>> {
    return this.missionsService.saveDraft(req.user.address, dto);
  }

  @Post('drafts/:draftId/publish')
  @UseGuards(JwtAuthGuard)
  publishDraft(
    @Param('draftId') draftId: string,
    @Body() dto: PublishDraftDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<Prisma.MissionGetPayload<null>> {
    return this.missionsService.publishDraft(draftId, req.user.address, dto);
  }

  @Post(':id/attach')
  @UseGuards(JwtAuthGuard)
  attachMission(
    @Param('id') id: string,
    @Body() dto: AttachMissionDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<Prisma.MissionGetPayload<null>> {
    return this.missionsService.attachMission(id, req.user.address, dto);
  }
}
