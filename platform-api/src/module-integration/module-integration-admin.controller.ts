import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { INTEGRATION_MODULE_IDS } from '@cocsi-mg/eevee-integration-module/legacy-assessment';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/user/user-role';
import { CreateModuleActivityBindingDto } from './dto/create-module-activity-binding.dto';
import { ModuleIntegrationService } from './module-integration.service';

class BindingListQuery {
  @IsOptional()
  @IsIn(INTEGRATION_MODULE_IDS)
  moduleId?: (typeof INTEGRATION_MODULE_IDS)[number];
}

@Controller('platform/module-activity-bindings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class ModuleIntegrationAdminController {
  constructor(private readonly integration: ModuleIntegrationService) {}

  @Get()
  list(@Query() query: BindingListQuery) {
    return this.integration.listBindings(query.moduleId);
  }

  @Post()
  create(@Body() dto: CreateModuleActivityBindingDto) {
    return this.integration.createBinding(dto);
  }
}
