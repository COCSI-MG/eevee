import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { JwtPayload } from 'src/auth/jwt.interface';
import { findEnabledPlatformModule } from './module-registry';

export interface IssuedModuleSession {
  moduleId: string;
  expiresIn: number;
  token: string;
}

export interface VerifiedModuleSession extends JwtPayload {
  application: 'eevee';
  realm: 'eevee-platform';
  tokenUse: 'module-session';
  module: string;
  sub: string;
}

function moduleEnvironmentSuffix(moduleId: string) {
  return moduleId.replace(/[^a-z0-9]/gi, '_').toUpperCase();
}

/**
 * Mints short-lived, audience-bound module sessions. The EEVEE browser
 * session remains an HttpOnly first-party cookie; this signed cookie is only
 * accepted by its named module and is never an application-wide bearer token.
 */
@Injectable()
export class ModuleSessionService {
  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {}

  isConfigured(moduleId: string): boolean {
    return (this.secretFor(moduleId)?.length ?? 0) >= 32;
  }

  issue(moduleId: string, user: JwtPayload): IssuedModuleSession {
    const module = findEnabledPlatformModule(
      moduleId,
      this.configService.get<string>('PLATFORM_MODULES_ENABLED'),
      this.configService.get<string>('PLATFORM_MODULE_DEFINITIONS_JSON'),
    );
    if (!module || !module.allowedRoles.includes(user.role)) {
      throw new UnauthorizedException('Módulo indisponível para esta conta.');
    }

    const secret = this.secretFor(moduleId);
    if (!secret || secret.length < 32) {
      throw new ServiceUnavailableException(
        'A sessão de módulos não está configurada.',
      );
    }

    const expiresIn = Math.min(
      Math.max(
        Number(
          this.configService.get<string>('PLATFORM_MODULE_SESSION_TTL_SECONDS'),
        ) || 600,
        60,
      ),
      900,
    );

    return {
      moduleId,
      expiresIn,
      token: this.jwtService.sign(
        {
          application: 'eevee',
          realm: 'eevee-platform',
          tokenUse: 'module-session',
          module: moduleId,
          userId: user.userId,
          email: user.email,
          role: user.role,
        },
        {
          algorithm: 'HS256',
          audience: moduleId,
          expiresIn,
          issuer:
            this.configService.get<string>('PLATFORM_MODULE_SESSION_ISSUER') ||
            'eevee-platform',
          secret,
          subject: `eevee:${user.userId}`,
        },
      ),
    };
  }

  /**
   * Verifies the user assertion a module backend forwards to an EEVEE service
   * integration. The assertion is still module-scoped; it is not the browser
   * EEVEE session and cannot be accepted for another module.
   */
  verifyAssertion(moduleId: string, token: string): VerifiedModuleSession {
    const module = findEnabledPlatformModule(
      moduleId,
      this.configService.get<string>('PLATFORM_MODULES_ENABLED'),
      this.configService.get<string>('PLATFORM_MODULE_DEFINITIONS_JSON'),
    );
    if (!module) throw new UnauthorizedException('Módulo indisponível.');

    const secret = this.secretFor(moduleId);
    if (!secret) {
      throw new ServiceUnavailableException(
        'A sessão de módulos não está configurada.',
      );
    }

    try {
      const payload = this.jwtService.verify<VerifiedModuleSession>(token, {
        algorithms: ['HS256'],
        audience: moduleId,
        issuer:
          this.configService.get<string>('PLATFORM_MODULE_SESSION_ISSUER') ||
          'eevee-platform',
        secret,
      });
      if (
        payload.application !== 'eevee' ||
        payload.realm !== 'eevee-platform' ||
        payload.tokenUse !== 'module-session' ||
        payload.module !== moduleId ||
        !Number.isSafeInteger(payload.userId) ||
        payload.userId <= 0 ||
        typeof payload.email !== 'string' ||
        !payload.email ||
        payload.sub !== `eevee:${payload.userId}`
      ) {
        throw new Error('Invalid module session claims');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Asserção de módulo inválida.');
    }
  }

  private secretFor(moduleId: string) {
    const moduleSecret = this.configService
      .get<string>(
        `PLATFORM_MODULE_SESSION_SECRET_${moduleEnvironmentSuffix(moduleId)}`,
      )
      ?.trim();
    // Preserve ESPEON's original deployment variable while new modules use a
    // dedicated key. The legacy variable is never used as a fallback by other
    // modules.
    if (moduleSecret) return moduleSecret;
    if (moduleId === 'espeon') {
      return this.configService
        .get<string>('PLATFORM_MODULE_SESSION_SECRET')
        ?.trim();
    }
    return undefined;
  }
}
