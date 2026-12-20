import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../auth/roles/roles.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { AdminActionsController } from './admin-actions.controller';
import { AdminActionsService } from './admin-actions.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [AuditController, AdminActionsController],
  providers: [AuditService, AdminActionsService, RolesGuard],
  exports: [AuditService, AdminActionsService],
})
export class AuditModule {}
