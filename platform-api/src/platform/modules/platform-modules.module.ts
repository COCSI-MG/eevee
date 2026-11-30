import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule } from 'src/auth/auth.module';
import { PlatformModulesController } from './platform-modules.controller';
import { ModuleSessionService } from './module-session.service';

@Module({
  imports: [AuthModule, JwtModule.register({})],
  controllers: [PlatformModulesController],
  providers: [ModuleSessionService],
  exports: [ModuleSessionService],
})
export class PlatformModulesModule {}
