import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { HunterController } from './hunter.controller';
import { HunterService } from './hunter.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [HunterController],
  providers: [HunterService],
})
export class HunterModule {}
