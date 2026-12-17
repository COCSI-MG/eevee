import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from 'src/auth/auth.module';
import { UserModule } from 'src/user/user.module';
import { AssignmentModule } from 'src/assignment/assignment.module';
import { Assignment } from 'src/assignment/entities/assignment.entity';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { LearningActivityModule } from 'src/learning-activity/learning-activity.module';
import { RequestContextModule } from 'src/request-context/request-context.module';
import { PlatformModulesModule } from '../modules/platform-modules.module';
import { ActivityService } from './activity.service';
import { ProjectAuthoringService } from './project-authoring.service';
import { ProjectAuthoringController } from './project-authoring.controller';
import {
  ActivityController,
  ActivityIntegrationController,
} from './activity.controller';
@Module({
  imports: [
    AuthModule,
    UserModule,
    AssignmentModule,
    LearningActivityModule,
    RequestContextModule,
    PlatformModulesModule,
    TypeOrmModule.forFeature([Assignment, Attempt]),
  ],
  providers: [ActivityService, ProjectAuthoringService],
  controllers: [ActivityController, ActivityIntegrationController, ProjectAuthoringController],
  exports: [ActivityService],
})
export class ActivityModule {}
