import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  ForbiddenException,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { ActivityService } from './activity.service';
import { UserService } from 'src/user/user.service';
import { getAuthCookieOptions } from 'src/auth/auth-cookie.util';
import {
  moduleCookieName,
  platformModuleCookiePath,
} from '../modules/module-registry';

@Injectable()
export class ActivityNoStore implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    context.switchToHttp().getResponse().setHeader('Cache-Control', 'no-store');
    return next.handle();
  }
}

@Controller('platform/activities')
@UseGuards(JwtAuthGuard)
@UseInterceptors(ActivityNoStore)
export class ActivityController {
  constructor(
    private readonly service: ActivityService,
    private readonly config: ConfigService,
  ) {}
  @Get('types') activityTypes(@Query('classId') classId?: string) {
    return this.service.activityTypes(classId);
  }
  @Get('catalog') catalog(
    @Query('classId') classId?: string,
    @Query('experience') experience?: string,
  ) {
    return this.service.catalog(classId, experience);
  }
  @Get('experiences') experiences(
    @Query('providerId') providerId?: string,
    @Query('workerType') workerType?: string,
  ) {
    return this.service.experiences(providerId, workerType);
  }
  @Get('providers') providers() {
    return this.service.providers();
  }
  @Get('providers/:providerId/catalog') sources(
    @Param('providerId') provider: string,
    @Query('classId') classId: string,
  ) {
    return this.service.providerCatalog(provider, classId);
  }
  @Post('bindings') bind(@Body() body: any) {
    return this.service.bind(body);
  }
  @Get(':providerId/:activityId/context') async context(
    @Param('providerId') provider: string,
    @Param('activityId') id: string,
    @Query('classId') classId?: string,
    @Query('experience') experience?: string,
    @Query('manage') manage?: string,
  ) {
    return this.service.context(
      provider,
      id,
      classId ?? (await this.service.referenceClass(provider, id)),
      experience,
      manage === 'true',
    );
  }
  @Get(':providerId/:activityId/attempts') async attempts(
    @Param('providerId') provider: string,
    @Param('activityId') id: string,
    @Query('classId') classId?: string,
    @Query('experience') experience?: string,
  ) {
    return this.service.history(
      provider,
      id,
      classId ?? (await this.service.referenceClass(provider, id)),
      experience,
    );
  }
  @Get(':providerId/:activityId/launch/:experienceId') async launch(
    @Param('providerId') provider: string,
    @Param('activityId') id: string,
    @Param('experienceId') experience: string,
    @Res() response: Response,
  ) {
    const { href, moduleSession } = await this.service.launch(
      provider,
      id,
      await this.service.referenceClass(provider, id),
      experience,
    );
    if (moduleSession)
      response.cookie(
        moduleCookieName(moduleSession.moduleId),
        moduleSession.token,
        {
          ...getAuthCookieOptions(this.config),
          maxAge: moduleSession.expiresIn * 1000,
          path: platformModuleCookiePath(moduleSession.moduleId),
        },
      );
    response.redirect(303, href);
  }
}

@Controller('activity-integration/v1')
@UseInterceptors(ActivityNoStore)
export class ActivityIntegrationController {
  constructor(
    private readonly service: ActivityService,
    private readonly users: UserService,
  ) {}
  @Post('principal') async principal(
    @Req() request: Request,
    @Body() body: any,
  ) {
    if (!body || Object.keys(body).length) throw new ForbiddenException();
    await this.service.integrationActor(request, this.users);
    return this.service.currentActor();
  }
  @Post('context') async context(@Req() request: Request, @Body() body: any) {
    const provider = await this.service.integrationActor(request, this.users);
    if (
      !body ||
      Object.keys(body).some(
        (k) => !['providerId', 'activityId', 'classId', 'manage'].includes(k),
      ) ||
      !provider.providerIds.includes(body.providerId)
    )
      throw new ForbiddenException();
    return this.service.context(
      body.providerId,
      body.activityId,
      body.classId,
      provider.experienceId,
      body.manage === true,
    );
  }
  @Post('progress') async progress(@Req() request: Request, @Body() body: any) {
    const provider = await this.service.integrationActor(request, this.users);
    if (
      !provider.providerIds.includes(body?.reference?.providerId) ||
      !('endpoint' in provider)
    )
      throw new ForbiddenException();
    return this.service.recordProgress(
      body.reference.providerId,
      provider.experienceId,
      body,
    );
  }
  @Post('authoring/:operation') async authoring(
    @Param('operation') operation: string,
    @Req() request: Request,
    @Body() body: any,
  ) {
    const module = await this.service.integrationActor(request, this.users);
    return this.service.managedAuthoring(module, operation, body);
  }
  @Post(':operation') async managed(
    @Param('operation') operation: string,
    @Req() request: Request,
    @Body() body: any,
  ) {
    const module = await this.service.integrationActor(request, this.users);
    return this.service.managedLearning(module, operation, body);
  }
}
