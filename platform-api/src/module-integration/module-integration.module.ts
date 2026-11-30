import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from 'src/auth/auth.module';
import { LearningActivityModule } from 'src/learning-activity/learning-activity.module';
import { PlatformModulesModule } from 'src/platform/modules/platform-modules.module';
import { UserModule } from 'src/user/user.module';
import { ModuleActivityBinding } from './entities/module-activity-binding.entity';
import { ModuleIntegrationRequest } from './entities/module-integration-request.entity';
import { ModuleIntegrationAdminController } from './module-integration-admin.controller';
import { ModuleIntegrationAuthService } from './module-integration-auth.service';
import { ModuleIntegrationController } from './module-integration.controller';
import { ModuleIntegrationService } from './module-integration.service';
import { LearningActivity } from 'src/learning-activity/entities/learning-activity.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ModuleActivityBinding,
      ModuleIntegrationRequest,
      LearningActivity,
    ]),
    AuthModule,
    UserModule,
    PlatformModulesModule,
    LearningActivityModule,
  ],
  controllers: [ModuleIntegrationController, ModuleIntegrationAdminController],
  providers: [ModuleIntegrationAuthService, ModuleIntegrationService],
})
export class ModuleIntegrationModule {}
