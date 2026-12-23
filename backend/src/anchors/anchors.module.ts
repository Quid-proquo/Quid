import { Module } from '@nestjs/common';
import { AnchorsController } from './anchors.controller';
import { AnchorDiscoveryService } from './anchor-discovery.service';
import { AnchorAuthService } from './anchor-auth.service';
import { AnchorAuthController } from './anchor-auth.controller';
import { AnchorHealthService } from './anchor-health.service';
import { AnchorsAdminController } from './anchors-admin.controller';
import { RolesGuard } from '../auth/roles/roles.guard';

@Module({
  controllers: [
    AnchorsController,
    AnchorAuthController,
    AnchorsAdminController,
  ],
  providers: [
    AnchorDiscoveryService,
    AnchorAuthService,
    AnchorHealthService,
    RolesGuard,
  ],
  exports: [AnchorDiscoveryService],
})
export class AnchorsModule {}
