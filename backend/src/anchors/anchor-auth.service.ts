import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { Networks, StrKey, WebAuth } from '@stellar/stellar-sdk';
import { PrismaService } from '../prisma/prisma.service';

export interface AnchorChallengeResult {
  transaction: string;
  domain: string;
}

@Injectable()
export class AnchorAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async challenge(
    domain: string,
    userAddress: string,
  ): Promise<AnchorChallengeResult> {
    this.validateAddress(userAddress);
    const toml = await this.fetchToml(domain);
    const signingKey = toml.SIGNING_KEY;
    const webAuthEndpoint = toml.WEB_AUTH_ENDPOINT;
    if (typeof signingKey !== 'string' || typeof webAuthEndpoint !== 'string') {
      throw new BadRequestException('Anchor does not support SEP-10');
    }
    if (StrKey.isValidContract(userAddress) && toml.SEP45 !== 'true') {
      throw new BadRequestException({
        code: 'unsupported',
        message:
          'Contract-account SEP-45 authentication is not supported by this anchor',
      });
    }

    const url = new URL(`${webAuthEndpoint.replace(/\/$/, '')}/challenge`);
    url.searchParams.set('account', userAddress);
    url.searchParams.set('home_domain', domain);
    const response = await fetch(url, { signal: this.timeoutSignal() });
    if (!response.ok)
      throw new BadRequestException('Anchor challenge request failed');
    const body = (await response.json()) as { transaction?: string };
    if (!body.transaction)
      throw new BadRequestException('Anchor returned no challenge');

    try {
      WebAuth.readChallengeTx(
        body.transaction,
        signingKey,
        this.config.get<string>('STELLAR_NETWORK', Networks.TESTNET),
        domain,
        domain,
      );
    } catch {
      throw new UnauthorizedException('Challenge was not signed by the anchor');
    }
    return { transaction: body.transaction, domain };
  }

  async exchangeToken(
    domain: string,
    userAddress: string,
    signedXdr: string,
  ): Promise<{ expiresAt: Date }> {
    this.validateAddress(userAddress);
    const toml = await this.fetchToml(domain);
    const webAuthEndpoint = toml.WEB_AUTH_ENDPOINT;
    if (typeof webAuthEndpoint !== 'string')
      throw new BadRequestException('Anchor does not support SEP-10');

    const response = await fetch(
      `${webAuthEndpoint.replace(/\/$/, '')}/token`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ transaction: signedXdr }),
        signal: this.timeoutSignal(),
      },
    );
    if (!response.ok)
      throw new UnauthorizedException('Anchor rejected the signed challenge');
    const body = (await response.json()) as {
      token?: string;
      expires_in?: number;
    };
    if (!body.token) throw new BadRequestException('Anchor returned no token');

    const expiresAt = new Date(Date.now() + (body.expires_in ?? 3600) * 1000);
    await (this.prisma as any).anchorSession.upsert({
      where: { userAddress_domain: { userAddress, domain } },
      create: {
        userAddress,
        domain,
        jwtEncrypted: this.encrypt(body.token),
        expiresAt,
      },
      update: { jwtEncrypted: this.encrypt(body.token), expiresAt },
    });
    return { expiresAt };
  }

  encrypt(value: string): string {
    const key = this.key();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return [
      iv.toString('base64'),
      tag.toString('base64'),
      encrypted.toString('base64'),
    ].join('.');
  }

  decrypt(value: string): string {
    const [ivPart, tagPart, encryptedPart] = value.split('.');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      Buffer.from(ivPart, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  private key(): Buffer {
    const raw = this.config.get<string>('ANCHOR_TOKEN_KEY');
    if (!raw) throw new Error('ANCHOR_TOKEN_KEY is not configured');
    const hex = /^[a-fA-F0-9]{64}$/.test(raw)
      ? Buffer.from(raw, 'hex')
      : undefined;
    const base64 = !hex ? Buffer.from(raw, 'base64') : undefined;
    const key = hex ?? base64;
    if (!key || key.length !== 32)
      throw new Error('ANCHOR_TOKEN_KEY must be 32 bytes');
    return key;
  }

  private validateAddress(address: string): void {
    if (
      !StrKey.isValidEd25519PublicKey(address) &&
      !StrKey.isValidContract(address)
    ) {
      throw new BadRequestException('Invalid Stellar account address');
    }
  }

  private async fetchToml(domain: string): Promise<Record<string, any>> {
    const response = await fetch(`https://${domain}/.well-known/stellar.toml`, {
      signal: this.timeoutSignal(),
    });
    if (!response.ok)
      throw new BadRequestException('Anchor TOML is unavailable');
    const text = await response.text();
    const result: Record<string, any> = {};
    for (const line of text.split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.+)$/i);
      if (!match) continue;
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      )
        value = value.slice(1, -1);
      result[match[1].toUpperCase()] = value;
    }
    return result;
  }

  private timeoutSignal(): AbortSignal {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 5000);
    return controller.signal;
  }
}
