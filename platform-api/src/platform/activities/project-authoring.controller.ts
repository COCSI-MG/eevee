import {
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { ProjectAuthoringService } from './project-authoring.service';
import { ActivityNoStore } from './activity.controller';

@Controller('platform/activities/authoring/:moduleId/project')
@UseGuards(JwtAuthGuard)
@UseInterceptors(ActivityNoStore)
export class ProjectAuthoringController {
  constructor(private readonly authoring: ProjectAuthoringService) {}
  @Post('classes') classes(@Param('moduleId') moduleId: string) {
    return this.authoring.classes(moduleId);
  }
  @Post('context') context(
    @Param('moduleId') moduleId: string,
    @Body() body: any,
  ) {
    return this.authoring.context(moduleId, body?.id);
  }
  @Post('save') save(@Param('moduleId') moduleId: string, @Body() body: any) {
    return this.authoring.save(moduleId, body);
  }
}
