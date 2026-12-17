import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthModule } from 'src/auth/auth.module';
import { UserRole } from 'src/user/user-role';
import { PlatformModulesModule } from './platform-modules.module';
import { ModuleSessionService } from './module-session.service';
const values = {
  PLATFORM_MODULES_ENABLED: 'espeon',
  PLATFORM_MODULE_SESSION_SECRET_ESPEON:
    'synthetic-dependency-wiring-secret-at-least-32-characters',
  PLATFORM_MODULE_SESSION_ISSUER: 'eevee-platform',
};
@Global()
@Module({
  providers: [
    { provide: ConfigService, useValue: { get: (key: string) => values[key] } },
  ],
  exports: [ConfigService],
})
class SyntheticConfigModule {}
@Module({})
class SyntheticAuthModule {}
it('boots the real module-session wiring and signs/verifies a module assertion without application DB services', async () => {
  const module = await Test.createTestingModule({
    imports: [SyntheticConfigModule, PlatformModulesModule],
  })
    .overrideModule(AuthModule)
    .useModule(SyntheticAuthModule)
    .compile();
  try {
    const service = module.get(ModuleSessionService),
      user = {
        userId: 23,
        email: 'student@example.test',
        role: UserRole.STUDENT,
      };
    const issued = service.issue('espeon', user);
    expect(service.verifyAssertion('espeon', issued.token)).toMatchObject({
      ...user,
      sub: 'eevee:23',
      module: 'espeon',
    });
  } finally {
    await module.close();
  }
});
