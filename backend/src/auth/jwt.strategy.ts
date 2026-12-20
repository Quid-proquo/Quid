import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';

interface JwtPayload {
  sub: string;
  address: string;
  iat: number;
  exp: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = configService.getOrThrow<string>('JWT_SECRET');

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { address: payload.address },
      select: { bannedAt: true },
    });
    const admins = (process.env.ADMIN_ADDRESSES ?? '')
      .split(',')
      .map((address) => address.trim())
      .filter(Boolean);
    if (user?.bannedAt && !admins.includes(payload.address)) {
      throw new UnauthorizedException('Account is banned');
    }
    return { userId: payload.sub, address: payload.address };
  }
}
