import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { INTEGRATION_MODULE_IDEMPOTENCY_HEADER } from '@cocsi-mg/eevee-integration-module/legacy-assessment';
import { ModuleIntegrationAuthService } from './module-integration-auth.service';
import { ModuleIntegrationService } from './module-integration.service';
import { SubmitModuleAttemptDto } from './dto/submit-module-attempt.dto';

@Controller('module-integration/v1')
export class ModuleIntegrationController {
  constructor(
    private readonly auth: ModuleIntegrationAuthService,
    private readonly integration: ModuleIntegrationService,
  ) {}

  @Get('catalog')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  async catalog(@Req() request: Request) {
    return this.integration.listCatalog(await this.auth.authenticate(request));
  }

  @Get('activities/:externalActivityId/context')
  @Throttle({ default: { limit: 240, ttl: 60000 } })
  async context(
    @Req() request: Request,
    @Param('externalActivityId') externalActivityId: string,
  ) {
    return this.integration.context(
      await this.auth.authenticate(request),
      externalActivityId,
    );
  }

  @Post('activities/:externalActivityId/attempts')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async submitAttempt(
    @Req() request: Request,
    @Param('externalActivityId') externalActivityId: string,
    @Headers(INTEGRATION_MODULE_IDEMPOTENCY_HEADER) idempotencyKey: string,
    @Body() body: SubmitModuleAttemptDto,
  ) {
    return this.integration.submitAttempt(
      await this.auth.authenticate(request),
      externalActivityId,
      body,
      idempotencyKey,
    );
  }
}
