import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UserRole } from 'src/user/user-role';
import { ModuleSessionService } from './module-session.service';

describe('ModuleSessionService', () => {
  const config = {
    get: jest.fn((key: string) =>
      ({
        PLATFORM_MODULES_ENABLED: 'espeon',
        PLATFORM_MODULE_SESSION_SECRET:
          'synthetic-module-session-secret-at-least-thirty-two-chars',
        PLATFORM_MODULE_SESSION_ISSUER: 'eevee-platform',
        PLATFORM_MODULE_SESSION_TTL_SECONDS: '300',
      })[key],
    ),
  };
  const jwt = {
    sign: jest.fn(() => 'module-token'),
    verify: jest.fn(() => ({
      application: 'eevee',
      realm: 'eevee-platform',
      tokenUse: 'module-session',
      module: 'espeon',
      userId: 23,
      email: 'student@example.test',
      role: UserRole.STUDENT,
      sub: 'eevee:23',
    })),
  };

  beforeEach(() => jest.clearAllMocks());

  it('issues an ESPEON-audience session with a bounded lifetime', async () => {
    const module = await Test.createTestingModule({
      providers: [
        ModuleSessionService,
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    const service = module.get(ModuleSessionService);

    expect(
      service.issue('espeon', {
        userId: 23,
        email: 'student@example.test',
        role: UserRole.STUDENT,
      }),
    ).toEqual({ moduleId: 'espeon', expiresIn: 300, token: 'module-token' });
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        application: 'eevee',
        module: 'espeon',
        tokenUse: 'module-session',
        userId: 23,
      }),
      expect.objectContaining({ audience: 'espeon', subject: 'eevee:23' }),
    );
  });

  it('does not issue sessions for a planned or disabled module', async () => {
    const module = await Test.createTestingModule({
      providers: [
        ModuleSessionService,
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    const service = module.get(ModuleSessionService);
    expect(() =>
      service.issue('sql-practice', {
        userId: 23,
        email: 'student@example.test',
        role: UserRole.STUDENT,
      }),
    ).toThrow(UnauthorizedException);
  });

  it('verifies a forwarded assertion only for its issued module and claims', async () => {
    const module = await Test.createTestingModule({
      providers: [
        ModuleSessionService,
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    const service = module.get(ModuleSessionService);
    expect(service.verifyAssertion('espeon', 'assertion')).toMatchObject({
      userId: 23,
      module: 'espeon',
    });
    expect(jwt.verify).toHaveBeenCalledWith(
      'assertion',
      expect.objectContaining({ audience: 'espeon' }),
    );
  });
});
