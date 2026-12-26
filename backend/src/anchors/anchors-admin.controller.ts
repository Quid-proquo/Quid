import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles/roles.guard';
import { Admin } from '../auth/roles/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AnchorHealthService } from './anchor-health.service';

@Controller('admin/anchors')
@UseGuards(JwtAuthGuard, RolesGuard)
@Admin()
export class AnchorsAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly health: AnchorHealthService,
  ) {}

  @Get()
  async list(): Promise<unknown> {
    return this.prisma.anchor.findMany({
      orderBy: [{ priority: 'desc' }, { domain: 'asc' }],
    });
  }

  @Post()
  create(
    @Body()
    body: {
      domain: string;
      name?: string;
      priority?: number;
      enabled?: boolean;
      countries?: string[];
      notes?: string;
    },
  ): Promise<unknown> {
    return this.prisma.anchor.upsert({
      where: { domain: body.domain },
      create: {
        domain: body.domain,
        name: body.name ?? body.domain,
        priority: body.priority ?? 0,
        enabled: body.enabled ?? true,
        countries: body.countries ?? [],
        notes: body.notes ?? null,
      },
      update: {
        name: body.name,
        priority: body.priority,
        enabled: body.enabled,
        countries: body.countries,
        notes: body.notes,
      },
    });
  }

  @Patch(':domain')
  update(
    @Param('domain') domain: string,
    @Body()
    body: {
      name?: string;
      priority?: number;
      enabled?: boolean;
      countries?: string[];
      notes?: string;
    },
  ): Promise<unknown> {
    return this.prisma.anchor.update({
      where: { domain },
      data: body,
    });
  }

  @Delete(':domain')
  disable(@Param('domain') domain: string): Promise<unknown> {
    return this.prisma.anchor.update({
      where: { domain },
      data: { enabled: false },
    });
  }

  @Get(':domain/health')
  async healthDetails(@Param('domain') domain: string) {
    const anchor = await this.prisma.anchor.findUnique({
      where: { domain },
    });
    const successRate = await this.health.successRate(domain);
    return { ...(anchor ?? { domain }), successRate };
  }
}
