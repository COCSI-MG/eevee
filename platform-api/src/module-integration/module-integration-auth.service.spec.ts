import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { ModuleIntegrationAuthService } from './module-integration-auth.service';
import { ModuleSessionService } from 'src/platform/modules/module-session.service';
import { UserService } from 'src/user/user.service';
import { UserRole } from 'src/user/user-role';

describe('ModuleIntegrationAuthService', () => {
  const credential = 'sql-practice-credential-at-least-thirty-two-characters';
  const request = (headers: Record<string, string>) =>
    ({ header: (name: string) => headers[name] }) as any;

  function service(
    overrides: {
      credential?: string;
      session?: unknown;
      user?: unknown;
    } = {},
  ) {
    const config = {
      get: jest.fn((key: string) =>
        key === 'INTEGRATION_MODULE_SQL_PRACTICE_SERVICE_CREDENTIAL'
          ? (overrides.credential ?? credential)
          : undefined,
      ),
    } as unknown as ConfigService;
    const sessions = {
      verifyAssertion: jest.fn(
        () =>
          overrides.session ?? {
            userId: 19,
            email: 'learner@example.test',
            role: UserRole.STUDENT,
          },
      ),
    } as unknown as ModuleSessionService;
    const users = {
      findOne: jest.fn(async () =>
        overrides.user === undefined
          ? { id: 19, email: 'learner@example.test', role: UserRole.STUDENT }
          : overrides.user,
      ),
    } as unknown as UserService;
    return new ModuleIntegrationAuthService(config, sessions, users);
  }

  it('binds a verified user assertion to exactly the credentialed module', async () => {
    await expect(
      service().authenticate(
        request({
          'X-EEVEE-Integration-Module': 'sql-practice',
          'X-EEVEE-Module-Credential': credential,
          'X-EEVEE-Module-Assertion': 'assertion',
        }),
      ),
    ).resolves.toEqual({
      moduleId: 'sql-practice',
      user: {
        userId: 19,
        email: 'learner@example.test',
        role: UserRole.STUDENT,
      },
    });
  });

  it('rejects a mismatched workload credential before trusting the assertion', async () => {
    await expect(
      service().authenticate(
        request({
          'X-EEVEE-Integration-Module': 'sql-practice',
          'X-EEVEE-Module-Credential':
            'wrong-credential-at-least-thirty-two-characters',
          'X-EEVEE-Module-Assertion': 'assertion',
        }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
