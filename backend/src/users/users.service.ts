import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { User, UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditRequestContext, AuditService } from '../audit/audit.service';

/** How long an email verification token stays valid (30 minutes per BE-079). */
const EMAIL_TOKEN_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Issue #331: the profile a signed-in client reads its role from.
   */
  async getByAddress(address: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { address } });

    if (!user) {
      throw new NotFoundException(`User ${address} not found`);
    }

    return user;
  }

  /**
   * Issue #331: persist the onboarding choice against the authenticated
   * address, so the role survives a cleared localStorage or a new device.
   *
   * The row already exists - SEP-10 verification upserts it before the JWT is
   * issued - so a miss here means the token outlived its user and is a 404
   * rather than a silent create.
   */
  async setRole(
    address: string,
    role: UserRole,
    context?: AuditRequestContext,
  ): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { address } });

    if (!user) {
      throw new NotFoundException(`User ${address} not found`);
    }

    if (user.role === role) {
      return user;
    }

    const updated = await this.prisma.user.update({
      where: { address },
      data: { role },
    });
    await this.audit.record({
      actor: address,
      action: 'role.change',
      targetType: 'user',
      targetId: address,
      before: { address, role: user.role },
      after: { address, role: updated.role },
      context,
    });
    return updated;
  }

  /**
   * BE-079: set the pending email address and generate a hashed verification
   * token. The token is stored hashed; the raw token would be emailed to the
   * user via SMTP. Returns `{ sent: true }` once the token is recorded.
   *
   * In this implementation we store the email on the user row immediately
   * and clear emailVerifiedAt, so queries can distinguish "unverified" from
   * "no email at all". The email is only usable for notifications once verified.
   */
  async initiateEmailVerification(
    address: string,
    email: string,
  ): Promise<{ sent: boolean }> {
    const user = await this.prisma.user.findUnique({ where: { address } });
    if (!user) {
      throw new NotFoundException(`User ${address} not found`);
    }

    if (!email || !email.includes('@')) {
      throw new BadRequestException('Invalid email address');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');
    const expiresAt = new Date(Date.now() + EMAIL_TOKEN_TTL_MS);

    // Invalidate any previous tokens for this user.
    await this.prisma.emailVerificationToken.deleteMany({
      where: { userAddress: address },
    });

    await this.prisma.$transaction([
      // Store the unverified email and clear any previous verification.
      this.prisma.user.update({
        where: { address },
        data: { email, emailVerifiedAt: null },
      }),
      // Store the hashed token.
      this.prisma.emailVerificationToken.create({
        data: { tokenHash, userAddress: address, expiresAt },
      }),
    ]);

    // In a real deployment the raw token would be emailed here via SMTP.
    // We log it at debug level only so it surfaces in test output.
    this.logger.debug(
      `Email verification token for ${address}: ${rawToken} (expires ${expiresAt.toISOString()})`,
    );

    return { sent: true };
  }

  /**
   * BE-079: verify the raw token the user received in their inbox.
   * Tokens are single-use and expire after 30 minutes.
   * Unverified emails never receive alert emails.
   */
  async verifyEmail(
    address: string,
    rawToken: string,
  ): Promise<{ verified: boolean }> {
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.userAddress !== address) {
      throw new BadRequestException('Invalid verification token');
    }

    if (record.expiresAt < new Date()) {
      await this.prisma.emailVerificationToken
        .delete({ where: { tokenHash } })
        .catch(() => {
          /* ignore */
        });
      throw new BadRequestException('Verification token has expired');
    }

    // Mark verified and delete the used token.
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { address },
        data: { emailVerifiedAt: new Date() },
      }),
      this.prisma.emailVerificationToken.delete({ where: { tokenHash } }),
    ]);

    return { verified: true };
  }
}
