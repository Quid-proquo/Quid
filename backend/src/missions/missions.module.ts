import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { MissionsController } from './missions.controller';
import { MissionsService } from './missions.service';
import { SubmissionsController } from '../submissions/submissions.controller';
import { SubmissionSyncService } from '../submissions/submission-sync.service';
import { ReportsModule } from '../reports/reports.module';
import { SubmissionReconcileService } from '../submissions/submission-reconcile.service';
import { DraftReconcileService } from './draft-reconcile.service';

@Module({
  imports: [PrismaModule, AuthModule, ReportsModule],
  controllers: [MissionsController, SubmissionsController],
  providers: [
    MissionsService,
    SubmissionSyncService,
    SubmissionReconcileService,
    DraftReconcileService,
  ],
})
export class MissionsModule {}
