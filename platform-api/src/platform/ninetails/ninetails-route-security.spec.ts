import { INestApplication, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Request } from 'express';
import * as request from 'supertest';
import { AssignmentService } from 'src/assignment/assignment.service';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { ClassAccessService } from 'src/auth/class-access.service';
import { clearModuleSessionCookie } from 'src/auth/auth-cookie.util';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt.interface';
import { JwtStrategy } from 'src/auth/strategies/jwt.strategy';
import { RequestContextService } from 'src/request-context/request-context.service';
import { UserRole } from 'src/user/user-role';
import { UserService } from 'src/user/user.service';
import { ModuleSessionService } from '../modules/module-session.service';
import { platformModuleCookiePath } from '../modules/module-registry';
import { PlatformModulesController } from '../modules/platform-modules.controller';
import { NinetailsController } from './ninetails.controller';

describe('Ninetails route and session security integration', () => {
  let app: INestApplication;
  let activeRequest: Request & { user?: JwtPayload };
  let enabled: string;
  const jwt = new JwtService();
  const key = 'synthetic-eevee-application-key-at-least-thirty-two-bytes';
  const moduleKey = 'synthetic-ninetails-module-key-distinct-at-least-thirty-two-bytes';
  const classes = new Map([[101, { id: 101, teacherId: 9 }], [202, { id: 202, teacherId: 20 }]]);
  const assignment = { id: 11, classId: 101, title: 'Synthetic authorized assignment', description: '', workerType: 'node_default', maxAttempts: 3, boilerplateContent: 'const starter = true;' };
  const users = new Map<number, { id: number; email: string; role: UserRole }>();
  const enrollments = new Set<string>();
  const attempts = { find: jest.fn() };
  const config = { get: jest.fn((name: string) => ({ JWT_SECRET: key, PLATFORM_MODULES_ENABLED: enabled, PLATFORM_MODULE_SESSION_SECRET_NINETAILS: moduleKey, PLATFORM_MODULE_SESSION_ISSUER: 'eevee-platform', PLATFORM_MODULE_SESSION_TTL_SECONDS: '300', ENV: 'production' } as Record<string, string>)[name]) };
  let access: ClassAccessService;
  const token = (userId = 23, role: UserRole = UserRole.STUDENT, patch: Record<string, unknown> = {}) => jwt.sign({ userId, email: 'stale-token-email@example.test', role, ...patch }, { secret: key, algorithm: 'HS256', ...(patch.exp === undefined ? { expiresIn: 60 } : {}) });
  const call = (path: string, value?: string) => {
    const result = request(app.getHttpServer()).get(`/v1/platform/${path}`);
    return value === undefined ? result : result.set('Cookie', `eevee_auth=${value}`);
  };

  beforeAll(async () => {
    const current = { getUser: () => activeRequest?.user };
    access = new ClassAccessService(
      { findOne: jest.fn(async ({ where }) => classes.get(where.id) ?? null) } as any,
      { findOne: jest.fn(async ({ where }) => enrollments.has(`${where.userId}:${where.classId}`) ? { id: 1 } : null) } as any,
      { findOne: jest.fn(async ({ where }) => where.id === 11 ? assignment : null) } as any,
      {} as any, current as unknown as RequestContextService,
    );
    const assignments = {
      findAllUserAssignments: jest.fn(async () => { await access.assertAssignmentAccess(11); return [assignment]; }),
      findOne: jest.fn(async (id: number) => { await access.assertAssignmentAccess(id); return assignment; }),
    };
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [NinetailsController, PlatformModulesController],
      providers: [JwtAuthGuard, JwtStrategy, ModuleSessionService,
        { provide: ConfigService, useValue: config }, { provide: JwtService, useValue: jwt },
        { provide: UserService, useValue: { findOne: jest.fn(async (id: number) => users.get(id) ?? null) } },
        { provide: ClassAccessService, useValue: access }, { provide: AssignmentService, useValue: assignments },
        { provide: getRepositoryToken(Attempt), useValue: attempts }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('v1');
    app.use((req: Request & { user?: JwtPayload }, _response, next) => { activeRequest = req; next(); });
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => {
    enabled = 'ninetails'; users.clear(); enrollments.clear(); attempts.find.mockReset(); attempts.find.mockResolvedValue([]);
    users.set(23, { id: 23, email: 'active-learner@example.test', role: UserRole.STUDENT });
    users.set(9, { id: 9, email: 'active-teacher@example.test', role: UserRole.TEACHER });
    users.set(20, { id: 20, email: 'foreign-teacher@example.test', role: UserRole.TEACHER });
    users.set(1, { id: 1, email: 'active-admin@example.test', role: UserRole.ADMIN });
    enrollments.add('23:101');
  });

  it('authenticates only the EEVEE cookie and rejects absent, bearer-only, expired or foreign tokens', async () => {
    const path = 'ninetails/assignments/11/context';
    expect((await call(path)).status).toBe(401);
    expect((await call(path).set('Authorization', `Bearer ${token()}`)).status).toBe(401);
    expect((await call(path, token(23, UserRole.STUDENT, { exp: 1 }))).status).toBe(401);
    expect((await call(path, token(23, UserRole.STUDENT, { application: 'espeon', realm: 'espeon' }))).status).toBe(401);
    const valid = await call(path, token()); expect(valid.status).toBe(200); expect(valid.headers['cache-control']).toBe('no-store');
  });

  it('returns only current account identity and never upgrades management from stale teacher claims', async () => {
    const staleTeacher = token(23, UserRole.TEACHER);
    const read = await call('ninetails/assignments/11/context', staleTeacher);
    expect(read.status).toBe(200); expect(read.body.actor).toEqual({ application: 'eevee', realm: 'eevee-platform', userId: 23, role: UserRole.STUDENT });
    expect((await call('ninetails/assignments/11/context?manage=true', staleTeacher)).status).toBe(404);
    users.delete(23);
    expect((await call('ninetails/assignments/11/context', staleTeacher)).status).toBe(401);
  });

  it('uses real class enrollment and current teacher ownership for read/manage authorization', async () => {
    expect((await call('ninetails/assignments/11/context', token())).status).toBe(200);
    expect((await call('ninetails/assignments/11/context?manage=true', token())).status).toBe(404);
    expect((await call('ninetails/assignments/11/context?manage=true', token(9, UserRole.TEACHER))).status).toBe(200);
    expect((await call('ninetails/assignments/11/context', token(20, UserRole.TEACHER))).status).toBe(404);
    expect((await call('ninetails/assignments/11/context?manage=true', token(20, UserRole.TEACHER))).status).toBe(404);
    expect((await call('ninetails/assignments/11/context?manage=true', token(1, UserRole.ADMIN))).status).toBe(200);
    enrollments.delete('23:101');
    expect((await call('ninetails/assignments/11/context', token())).status).toBe(404);
    expect((await call('ninetails/assignments/11/attempts', token())).status).toBe(404);
    expect(attempts.find).not.toHaveBeenCalled();
  });

  it('enforces the disabled flag on every host adapter endpoint', async () => {
    enabled = 'espeon';
    for (const path of ['ninetails/catalog', 'ninetails/assignments/11/context', 'ninetails/assignments/11/attempts']) expect((await call(path, token())).status).toBe(404);
    expect(attempts.find).not.toHaveBeenCalled();
  });

  it('rejects nonnumeric assignment routes before controller access', async () => {
    for (const id of ['not-an-id', '1.5']) expect((await call(`ninetails/assignments/${id}/context`, token())).status).toBe(400);
    expect((await call('ninetails/assignments/999/context', token())).status).toBe(404);
  });

  it('scopes attempt queries to the active account and strips unselected source and staff fields', async () => {
    attempts.find.mockResolvedValue([{ id: 9, status: 'completed', score: 1, isAcceptable: true, report: 'Synthetic public feedback', createdAt: new Date('2026-01-01T00:00:00Z'), sourceSnapshotId: 'a'.repeat(64), userId: 23, receivedWork: { 'main.ts': 'private-source' }, refinedReport: 'staff-private-review', evidence: 'staff-private-evidence' }]);
    const response = await call('ninetails/assignments/11/attempts?userId=99', token());
    expect(response.status).toBe(200); expect(attempts.find).toHaveBeenCalledWith(expect.objectContaining({ where: { assignmentId: 11, userId: 23 }, take: 20 }));
    expect(Object.keys(response.body[0]).sort()).toEqual(['createdAt', 'id', 'isAcceptable', 'report', 'score', 'sourceSnapshotId', 'status']);
    expect(JSON.stringify(response.body)).not.toContain('private-source'); expect(JSON.stringify(response.body)).not.toContain('staff-private');
  });

  it('issues the Ninetails module cookie only at its registered route with a distinct JWT audience', async () => {
    const response = await call('modules/ninetails/session', token()); expect(response.status).toBe(200);
    expect(response.body).toEqual({ moduleId: 'ninetails', expiresIn: 300 });
    const cookie = (response.headers['set-cookie'] as unknown as string[]).find(value => value.startsWith('eevee_module_ninetails='))!;
    expect(cookie).toContain('Path=/ninetails/'); expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('Secure'); expect(cookie).toContain('SameSite=Lax');
    const moduleToken = decodeURIComponent(cookie.split(';')[0].split('=').slice(1).join('='));
    expect(jwt.verify(moduleToken, { secret: moduleKey, algorithms: ['HS256'], issuer: 'eevee-platform', audience: 'ninetails' })).toMatchObject({ application: 'eevee', realm: 'eevee-platform', tokenUse: 'module-session', module: 'ninetails', sub: 'eevee:23' });
    expect((await call('ninetails/assignments/11/context', moduleToken)).status).toBe(401);
    const otherAudience = jwt.sign({ application: 'eevee', realm: 'eevee-platform', tokenUse: 'module-session', module: 'espeon', userId: 23, email: 'synthetic@example.test', role: UserRole.STUDENT }, { secret: moduleKey, audience: 'espeon', issuer: 'eevee-platform', expiresIn: 300, subject: 'eevee:23' });
    expect(() => jwt.verify(otherAudience, { secret: moduleKey, algorithms: ['HS256'], issuer: 'eevee-platform', audience: 'ninetails' })).toThrow();
  });

  it('keeps registry cookie scope and logout clearing aligned and hides disabled session issuance', async () => {
    expect(platformModuleCookiePath('ninetails')).toBe('/ninetails/');
    const response = { clearCookie: jest.fn() };
    clearModuleSessionCookie(response as any, config as unknown as ConfigService, 'ninetails');
    expect(response.clearCookie).toHaveBeenCalledWith('eevee_module_ninetails', expect.objectContaining({ path: '/ninetails/', httpOnly: true, secure: true }));
    enabled = '';
    expect((await call('modules/ninetails/session', token())).status).toBe(401);
  });
});
