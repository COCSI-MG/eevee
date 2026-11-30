import {
  Controller,
  Get,
  Header,
  Module,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthModule } from 'src/auth/auth.module';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt.interface';
import { BullMQModule } from 'src/bullmq/bullmq.module';
import { PlatformModulesModule } from './platform-modules.module';
import { PlatformHealthService } from './platform-health.service';

@Controller('platform/modules/status')
@UseGuards(JwtAuthGuard)
export class PlatformHealthController {
  constructor(private readonly health: PlatformHealthService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @SkipThrottle()
  status(@Req() request: Request & { user: JwtPayload }) {
    return this.health.status(request.user.role);
  }
}

@Module({
  imports: [AuthModule, BullMQModule, PlatformModulesModule],
  controllers: [PlatformHealthController],
  providers: [PlatformHealthService],
})
export class PlatformHealthModule {}
