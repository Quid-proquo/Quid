import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { MissionsController } from './missions.controller';
import { MissionsService } from './missions.service';
import { SubmissionsController } from '../submissions/submissions.controller';
import { SubmissionSyncService } from '../submissions/submission-sync.service';
import { ReportsModule } from '../reports/reports.module';
import { SavedMissionsController } from './saved.controller';
import { SavedMissionsService } from './saved-missions.service';
import { MissionSearchService } from './search/mission-search.service';

@Module({
  imports: [PrismaModule, AuthModule, ReportsModule],
  controllers: [
    MissionsController,
    SubmissionsController,
    SavedMissionsController,
  ],
  providers: [
    MissionsService,
    SubmissionSyncService,
    SavedMissionsService,
    MissionSearchService,
  ],
})
export class MissionsModule {}
