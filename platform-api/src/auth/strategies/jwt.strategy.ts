import { UserRole } from 'src/user/user-role';
import { assertTokenContext } from '@cocsi-mg/eevee-platform-auth';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtPayload } from '../jwt.interface';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { getTokenFromCookieHeader } from '../auth-cookie.util';
import { UserService } from 'src/user/user.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly userService: UserService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request: Request) =>
          getTokenFromCookieHeader(request?.headers?.cookie),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'), // Use the environment variable
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    try {
      if (
        !Number.isSafeInteger(payload?.userId) ||
        payload.userId <= 0 ||
        typeof payload.email !== 'string' ||
        !payload.email ||
        !Object.values(UserRole).includes(payload.role)
      ) {
        throw new Error('Invalid EEVEE token claims');
      }
      assertTokenContext(
        payload,
        { application: 'eevee', realm: 'eevee' },
        { allowLegacyUnscoped: true },
      );
    } catch {
      throw new UnauthorizedException(
        'Token belongs to another application or realm.',
      );
    }
    const user = await this.userService.findOne(payload.userId);
    if (!user)
      throw new UnauthorizedException('Account is inactive or unavailable.');
    return {
      userId: user.id,
      email: user.email,
      role: user.role,
      familyId: payload.familyId,
      exp: payload.exp,
    };
  }
}
