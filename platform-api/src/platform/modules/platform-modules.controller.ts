import { Controller, Get, Param, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt.interface';
import { getAuthCookieOptions } from 'src/auth/auth-cookie.util';
import {
  visiblePlatformModules,
  platformModuleCookiePath,
} from './module-registry';
import { ModuleSessionService } from './module-session.service';

function moduleCookieName(moduleId: string) {
  return `eevee_module_${moduleId}`;
}

@Controller('platform/modules')
@UseGuards(JwtAuthGuard)
export class PlatformModulesController {
  constructor(
    private readonly configService: ConfigService,
    private readonly moduleSessionService: ModuleSessionService,
  ) {}

  @Get()
  @SkipThrottle()
  list(@Req() request: Request & { user: JwtPayload }) {
    return visiblePlatformModules(
      request.user.role,
      this.configService.get<string>('PLATFORM_MODULES_ENABLED'),
      this.configService.get<string>('PLATFORM_MODULE_DEFINITIONS_JSON'),
    ).map(
      ({ allowedRoles: _allowedRoles, healthEndpoint: _endpoint, ...module }) =>
        module,
    );
  }

  @Get(':moduleId/session')
  @SkipThrottle()
  session(
    @Param('moduleId') moduleId: string,
    @Req() request: Request & { user: JwtPayload },
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = this.moduleSessionService.issue(moduleId, request.user);
    response.cookie(moduleCookieName(moduleId), session.token, {
      ...getAuthCookieOptions(this.configService),
      maxAge: session.expiresIn * 1000,
      path: platformModuleCookiePath(moduleId),
    });
    return { moduleId: session.moduleId, expiresIn: session.expiresIn };
  }
}
