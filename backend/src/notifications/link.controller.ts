import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import * as crypto from 'crypto';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    address: string;
  };
}

/** How long a link code is valid (10 minutes per BE-080). */
const LINK_CODE_TTL_MS = 10 * 60 * 1000;

/**
 * BE-080: notification link management.
 *
 * POST /api/notifications/links/telegram – returns a one-time Telegram deep-link.
 * POST /api/notifications/links/discord  – starts the Discord OAuth2 flow.
 * POST /api/notifications/links/telegram/callback – bot webhook: /start <code> handler.
 * POST /api/notifications/links/discord/callback  – Discord OAuth2 callback.
 * DELETE /api/notifications/links/:channel – unlink.
 */
@Controller('notifications/links')
export class LinkController {
  private readonly logger = new Logger(LinkController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ─── Telegram ─────────────────────────────────────────────────────────────

  /**
   * POST /api/notifications/links/telegram
   * Returns a single-use deep-link for the Telegram bot.
   */
  @Post('telegram')
  @UseGuards(JwtAuthGuard)
  async startTelegramLink(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ url: string }> {
    const botUsername = this.config.get<string>('TELEGRAM_BOT_USERNAME');
    if (!botUsername) {
      throw new BadRequestException('Telegram bot is not configured');
    }

    const { code, codeHash } = this.generateCode();
    const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS);

    await this.prisma.notificationLinkCode.create({
      data: {
        codeHash,
        userAddress: req.user.address,
        channel: 'TELEGRAM',
        expiresAt,
      },
    });

    return { url: `https://t.me/${botUsername}?start=${code}` };
  }

  /**
   * POST /api/notifications/links/telegram/callback
   * Telegram bot webhook: called when a user sends /start <code> to the bot.
   * Verifies the secret token header before accepting the payload.
   */
  @Post('telegram/callback')
  async telegramWebhook(
    @Body() body: { message?: { chat?: { id: number }; text?: string } },
    @Req() req: Request,
  ): Promise<{ ok: boolean }> {
    const secretToken = this.config.get<string>('TELEGRAM_WEBHOOK_SECRET');
    if (secretToken) {
      const header = req.headers['x-telegram-bot-api-secret-token'];
      if (header !== secretToken) {
        throw new UnauthorizedException('Invalid Telegram secret token');
      }
    }

    const text = body?.message?.text ?? '';
    const chatId = body?.message?.chat?.id;

    if (!chatId) {
      return { ok: true };
    }

    // Extract the start code from "/start <code>"
    const match = /^\/start\s+(\S+)/.exec(text);
    if (!match) {
      return { ok: true };
    }

    const code = match[1];
    const codeHash = this.hashCode(code);

    const record = await this.prisma.notificationLinkCode.findUnique({
      where: { codeHash },
    });

    if (
      !record ||
      record.channel !== 'TELEGRAM' ||
      record.expiresAt < new Date()
    ) {
      this.logger.debug(`Telegram link code not found or expired: ${codeHash}`);
      return { ok: true };
    }

    // Delete the code (single-use).
    await this.prisma.notificationLinkCode.delete({ where: { codeHash } });

    // Upsert the link.
    await this.prisma.notificationLink.upsert({
      where: {
        userAddress_channel: {
          userAddress: record.userAddress,
          channel: 'TELEGRAM',
        },
      },
      create: {
        userAddress: record.userAddress,
        channel: 'TELEGRAM',
        externalId: String(chatId),
      },
      update: { externalId: String(chatId) },
    });

    this.logger.log(`Linked Telegram chat ${chatId} to ${record.userAddress}`);

    return { ok: true };
  }

  // ─── Discord ──────────────────────────────────────────────────────────────

  /**
   * POST /api/notifications/links/discord
   * Returns a Discord OAuth2 authorization URL for the user to visit.
   */
  @Post('discord')
  @UseGuards(JwtAuthGuard)
  async startDiscordLink(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ url: string }> {
    const clientId = this.config.get<string>('DISCORD_CLIENT_ID');
    const redirectUri = this.config.get<string>('DISCORD_REDIRECT_URI');

    if (!clientId || !redirectUri) {
      throw new BadRequestException('Discord OAuth2 is not configured');
    }

    const { code, codeHash } = this.generateCode();
    const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS);

    await this.prisma.notificationLinkCode.create({
      data: {
        codeHash,
        userAddress: req.user.address,
        channel: 'DISCORD',
        expiresAt,
      },
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'identify',
      state: code,
    });

    return {
      url: `https://discord.com/api/oauth2/authorize?${params.toString()}`,
    };
  }

  /**
   * GET /api/notifications/links/discord/callback
   * Discord OAuth2 redirect: exchanges the code for a user ID and stores the link.
   */
  @Get('discord/callback')
  async discordCallback(
    @Req() req: Request & { query: { code?: string; state?: string } },
  ): Promise<{ linked: boolean }> {
    const { code: oauthCode, state } = req.query;

    if (!oauthCode || !state) {
      throw new BadRequestException('Missing code or state');
    }

    const stateHash = this.hashCode(state);
    const record = await this.prisma.notificationLinkCode.findUnique({
      where: { codeHash: stateHash },
    });

    if (
      !record ||
      record.channel !== 'DISCORD' ||
      record.expiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired Discord state');
    }

    // Delete the state code (single-use).
    await this.prisma.notificationLinkCode.delete({
      where: { codeHash: stateHash },
    });

    const clientId = this.config.get<string>('DISCORD_CLIENT_ID');
    const clientSecret = this.config.get<string>('DISCORD_CLIENT_SECRET');
    const redirectUri = this.config.get<string>('DISCORD_REDIRECT_URI');

    if (!clientId || !clientSecret || !redirectUri) {
      throw new BadRequestException('Discord OAuth2 is not configured');
    }

    // Exchange the OAuth2 code for an access token.
    const tokenResponse = await fetch(
      'https://discord.com/api/v10/oauth2/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'authorization_code',
          code: oauthCode,
          redirect_uri: redirectUri,
        }).toString(),
      },
    );

    if (!tokenResponse.ok) {
      const body = await tokenResponse.text().catch(() => '');
      throw new BadRequestException(`Discord token exchange failed: ${body}`);
    }

    const tokenData = (await tokenResponse.json()) as { access_token: string };

    // Fetch the Discord user identity.
    const userResponse = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userResponse.ok) {
      throw new BadRequestException('Failed to fetch Discord user identity');
    }

    const discordUser = (await userResponse.json()) as { id: string };

    // Upsert the link.
    await this.prisma.notificationLink.upsert({
      where: {
        userAddress_channel: {
          userAddress: record.userAddress,
          channel: 'DISCORD',
        },
      },
      create: {
        userAddress: record.userAddress,
        channel: 'DISCORD',
        externalId: discordUser.id,
      },
      update: { externalId: discordUser.id },
    });

    this.logger.log(
      `Linked Discord user ${discordUser.id} to ${record.userAddress}`,
    );

    return { linked: true };
  }

  // ─── Unlinking ────────────────────────────────────────────────────────────

  /**
   * DELETE /api/notifications/links/:channel
   * Removes the user's link for the given channel.
   */
  @Delete(':channel')
  @UseGuards(JwtAuthGuard)
  async unlink(
    @Param('channel') channel: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ unlinked: boolean }> {
    const normalised = channel.toUpperCase();
    if (!['TELEGRAM', 'DISCORD'].includes(normalised)) {
      throw new NotFoundException(`Unknown channel: ${channel}`);
    }

    const deleted = await this.prisma.notificationLink.deleteMany({
      where: {
        userAddress: req.user.address,
        channel: normalised,
      },
    });

    return { unlinked: deleted.count > 0 };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private generateCode(): { code: string; codeHash: string } {
    const code = crypto.randomBytes(24).toString('hex');
    return { code, codeHash: this.hashCode(code) };
  }

  private hashCode(code: string): string {
    return crypto.createHash('sha256').update(code).digest('hex');
  }
}
