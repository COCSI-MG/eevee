import { AsyncLocalStorage } from 'node:async_hooks';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { ClassAccessService } from 'src/auth/class-access.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtStrategy } from 'src/auth/strategies/jwt.strategy';
import { UserService } from 'src/user/user.service';
import { UserRole } from 'src/user/user-role';
import {
  ActivityController,
  ActivityIntegrationController,
} from './activity.controller';
import { ActivityService } from './activity.service';
import { ModuleSessionService } from '../modules/module-session.service';

describe('Unified activity routes over synthetic loopback HTTP', () => {
  let app: INestApplication,
    base: string,
    service: ActivityService,
    sessions: ModuleSessionService;
  const storage = new AsyncLocalStorage<any>();
  const jwt = new JwtService();
  const jwtKey = 'synthetic-eevee-browser-session-key-at-least-thirty-two';
  const moduleKey = 'synthetic-espeon-assertion-key-at-least-thirty-two';
  const credential = 'synthetic-espeon-workload-credential-at-least-thirty-two';
  const bindingId = '550e8400-e29b-41d4-a716-446655440000';
  const marker = 'synthetic-staff-only-route-marker';
  const users = new Map<number, any>();
  const enrollments = new Set<string>();
  const classes = new Map([
    [101, { id: 101, teacherId: 9, activityModules: ['eevee','ninetails','chemistry-lab','espeon','learning-exercises'] }],
    [202, { id: 202, teacherId: 20, activityModules: ['eevee','ninetails','chemistry-lab','espeon','learning-exercises'] }],
  ]);
  const assignment: any = {
    id: 11,
    classId: 101,
    title: 'One programming task',
    description: 'Public description',
    workerType: 'node_default',
    maxAttempts: 3,
    activityModuleId: 'ninetails', allowedExperiences: ['ninetails'],
    executionMode: 'batch',
    startDate: null,
    dueDate: null,
    boilerplateContent: 'const student = true;',
    detectionEvidence: marker,
    answerKeyContent: marker,
  };
  const binding = {
    id: bindingId,
    providerId: 'espeon',
    externalId: '37',
    classId: 101,
    title: 'SQL activity',
    description: 'Public SQL activity',
    capabilities: ['espeon.sql/v1'],
    allowedExperiences: ['sql-lab'],
    published: true,
    startAt: null,
    dueAt: null,
  };
  const configValues: Record<string, string> = {
    JWT_SECRET: jwtKey,
    PLATFORM_MODULES_ENABLED: 'ninetails,espeon',
    PLATFORM_MODULE_SESSION_SECRET_ESPEON: moduleKey,
    PLATFORM_MODULE_SESSION_SECRET_NINETAILS: moduleKey + '-distinct',
    ESPEON_CREDENTIAL: credential,
    ENV: 'production',
    ACTIVITY_PROVIDERS_JSON: JSON.stringify([
      {
        id: 'espeon',
        moduleId: 'espeon',
        endpoint: 'https://espeon.example.test/api',
        credentialEnv: 'ESPEON_CREDENTIAL',
        schema: 'espeon.sql/v1',
        experience: {
          id: 'sql-lab',
          label: 'SQL lab',
          routePrefix: '/modules/espeon/',
          routeTemplate: '/modules/espeon/activity/{activityId}',
          capabilities: ['espeon.sql/v1'],
        },
      },
    ]),
  };
  const config = { get: jest.fn((key: string) => configValues[key]) };
  const context = {
    getUser: () => storage.getStore()?.user ?? storage.getStore()?.request.user,
    set: (key: string, value: any) => {
      storage.getStore()[key] = value;
    },
  };
  const db = {
    query: jest.fn(async (sql: string, params: any[]) => {
      if (sql.startsWith('SELECT * FROM activity_binding'))
        return params[0] === binding.id &&
          params[1] === binding.providerId &&
          params[2] === 101
          ? [binding]
          : [];
      if (sql.startsWith('SELECT "classId"'))
        return params[0] === binding.id && params[1] === binding.providerId
          ? [{ classId: 101 }]
          : [];
      if (sql.startsWith('SELECT b.*'))
        return params[0] === 101 ? [binding] : [];
      throw Error('Unexpected synthetic route query');
    }),
    transaction: jest.fn(),
  };
  let outbound: jest.SpyInstance;
  const token = (
    userId = 23,
    role: UserRole = UserRole.STUDENT,
    extra: Record<string, unknown> = {},
  ) =>
    jwt.sign(
      { userId, email: 'stale@example.test', role, ...extra },
      {
        secret: jwtKey,
        algorithm: 'HS256',
        ...(extra.exp === undefined ? { expiresIn: 60 } : {}),
      },
    );
  const get = (path: string, value: string | undefined = token()) => {
    const call = request(base).get('/v1/platform/activities/' + path);
    return value === undefined
      ? call
      : call.set('Cookie', `eevee_auth=${value}`);
  };
  const integration = (
    path: string,
    body: any,
    headers: Record<string, string> = {},
  ) =>
    request(base)
      .post('/v1/activity-integration/v1/' + path)
      .set(headers)
      .send(body);
  const trustedHeaders = (role: UserRole = UserRole.STUDENT) => ({
    'X-EEVEE-Integration-Module': 'espeon',
    'X-EEVEE-Module-Credential': credential,
    'X-EEVEE-Module-Assertion': sessions.issue('espeon', {
      userId: 23,
      email: 'stale@example.test',
      role,
    }).token,
  });

  beforeAll(async () => {
    const access = new ClassAccessService(
      {
        findOne: jest.fn(async ({ where }) => classes.get(where.id) ?? null),
      } as any,
      {
        findOne: jest.fn(async ({ where }) =>
          enrollments.has(`${where.userId}:${where.classId}`)
            ? { id: 1 }
            : null,
        ),
      } as any,
      {} as any,
      {} as any,
      context as any,
    );
    sessions = new ModuleSessionService(config as any, jwt);
    service = new ActivityService(
      config as any,
      db as any,
      access,
      context as any,
      {
        findOne: jest.fn(async () => assignment),
        findAssignmentsByClass: jest.fn(async () => [assignment]),
      } as any,
      { list: jest.fn(async () => []), get: jest.fn() } as any,
      sessions,
      {
        findOne: jest.fn(async ({ where }) =>
          where.id === 11 ? assignment : null,
        ),
        find: jest.fn(async () => [assignment]),
      } as any,
      { find: jest.fn(async () => []) } as any,
    );
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [ActivityController, ActivityIntegrationController],
      providers: [
        JwtAuthGuard,
        JwtStrategy,
        { provide: ActivityService, useValue: service },
        { provide: ConfigService, useValue: config },
        {
          provide: UserService,
          useValue: {
            findOne: jest.fn(async (id: number) => users.get(id) ?? null),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('v1');
    app.use((req, _res, next) => storage.run({ request: req }, next));
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    outbound = jest.spyOn(global, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            content: {
              exerciseListId: '37',
              exercises: [
                {
                  id: 'sql-1',
                  name: 'Select rows',
                  description: 'Public prompt',
                  solution_query: marker,
                },
              ],
              staffEvidence: marker,
            },
          }),
          { status: 200 },
        ),
    );
  });
  afterAll(async () => {
    outbound?.mockRestore();
    await app?.close();
  });
  beforeEach(() => {
    configValues.PLATFORM_MODULES_ENABLED = 'ninetails,espeon';
    assignment.activityModuleId = 'ninetails';
    assignment.workerType = 'node_default';
    users.clear();
    enrollments.clear();
    enrollments.add('23:101');
    for (const [id, role] of [
      [23, UserRole.STUDENT],
      [9, UserRole.TEACHER],
      [20, UserRole.TEACHER],
      [1, UserRole.ADMIN],
    ] as Array<[number, UserRole]>)
      users.set(id, { id, email: `current-${id}@example.test`, role });
    db.query.mockClear();
    db.transaction.mockClear();
    outbound.mockClear();
  });

  it('requires an active EEVEE cookie, rejecting bearer-only, expired and foreign-context sessions', async () => {
    const path = 'assignments/11/context?classId=101';
    expect(
      (await request(base).get('/v1/platform/activities/' + path)).status,
    ).toBe(401);
    expect(
      (
        await request(base)
          .get('/v1/platform/activities/' + path)
          .set('Authorization', `Bearer ${token()}`)
      ).status,
    ).toBe(401);
    expect(
      (await get(path, token(23, UserRole.STUDENT, { exp: 1 }))).status,
    ).toBe(401);
    expect(
      (
        await get(
          path,
          token(23, UserRole.STUDENT, {
            application: 'espeon',
            realm: 'espeon',
          }),
        )
      ).status,
    ).toBe(401);
    const valid = await get(path);
    expect(valid.status).toBe(200);
    expect(valid.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(valid.body)).not.toContain(marker);
  });

  it('reloads current browser identity before class read/manage checks instead of trusting a stale teacher assertion', async () => {
    expect(
      (
        await get(
          'assignments/11/context?manage=true',
          token(23, UserRole.TEACHER),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await get(
          'assignments/11/context?manage=true',
          token(9, UserRole.TEACHER),
        )
      ).status,
    ).toBe(200);
    expect(
      (await get('assignments/11/context', token(20, UserRole.TEACHER))).status,
    ).toBe(404);
    users.delete(23);
    expect((await get('assignments/11/context')).status).toBe(401);
  });

  it('denies a foreign class and enrollment removal before reading external provider content', async () => {
    expect(
      (await get(`espeon/${bindingId}/context?classId=202&experience=sql-lab`))
        .status,
    ).toBe(404);
    enrollments.clear();
    expect(
      (await get(`espeon/${bindingId}/context?classId=101&experience=sql-lab`))
        .status,
    ).toBe(404);
    expect(outbound).not.toHaveBeenCalled();
  });

  it('launch redirects preserve task identity and ignore caller redirect/class substitutions', async () => {
    const response = await get(
      'assignments/11/launch/ninetails?redirect=https://attacker.example&classId=202',
    );
    expect(response.status).toBe(303);
    expect(response.headers.location).toBe('/ninetails/assignment/11');
    expect(response.headers['cache-control']).toBe('no-store');
    assignment.activityModuleId = 'eevee';
    expect((await get('assignments/11/launch/ninetails')).status).toBe(404);
  });

  it('rejects disabled or incompatible experiences through the same generic context route', async () => {
    configValues.PLATFORM_MODULES_ENABLED = 'espeon';
    expect(
      (await get('assignments/11/context?experience=ninetails')).status,
    ).toBe(404);
    configValues.PLATFORM_MODULES_ENABLED = 'ninetails,espeon';
    assignment.workerType = 'java_default';
    expect(
      (await get('assignments/11/context?experience=ninetails')).status,
    ).toBe(404);
  });

  it('requires server-only headers and rejects browser credential/grade spoofing before outbound content access', async () => {
    const body = { providerId: 'espeon', activityId: bindingId, classId: 101 };
    const missing = await integration('context', {
      ...body,
      credential,
      role: 'admin',
      score: 1,
    });
    expect([401, 403]).toContain(missing.status);
    expect(
      (
        await integration('context', body, {
          'X-EEVEE-Integration-Module': 'espeon',
          'X-EEVEE-Module-Credential': 'wrong',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await integration(
          'context',
          { ...body, providerId: 'assignments' },
          trustedHeaders(),
        )
      ).status,
    ).toBe(403);
    expect(
      (await integration('context', { ...body, grade: 100 }, trustedHeaders()))
        .status,
    ).toBe(403);
    expect(outbound).not.toHaveBeenCalled();
  });

  it('integration reloads the actual account, denying stale admin assertions for manage and deleted accounts', async () => {
    const body = { providerId: 'espeon', activityId: bindingId, classId: 101 };
    const headers = trustedHeaders(UserRole.ADMIN);
    expect(
      (await integration('context', { ...body, manage: true }, headers)).status,
    ).toBe(404);
    const read = await integration('context', body, headers);
    expect(read.status).toBe(201);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(read.body)).not.toContain(marker);
    expect(JSON.stringify(read.body)).not.toContain(credential);
    users.delete(23);
    expect((await integration('context', body, headers)).status).toBe(403);
  });

  it('the progress integration rejects forged grades and actor identity without creating attempts or progress', async () => {
    const body = {
      reference: { providerId: 'espeon', activityId: bindingId },
      classId: 101,
      operationId: '550e8400-e29b-41d4-a716-446655440001',
      state: 'completed',
    };
    for (const patch of [
      { score: 1 },
      { grade: 100 },
      { userId: 1 },
      { role: 'admin' },
      { credential },
    ])
      expect(
        (await integration('progress', { ...body, ...patch }, trustedHeaders()))
          .status,
      ).toBe(400);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('malformed public provider, experience and native IDs produce bounded client errors', async () => {
    for (const path of [
      'assignments/11.0/context?classId=101',
      'assignments/11/context?classId=0x65',
      'Unknown/11/context?classId=101',
      'assignments/11/context?classId=101&experience=Unknown',
      'unknown/11/context?classId=101',
    ]) {
      const result = await get(path);
      expect(result.status).toBeGreaterThanOrEqual(400);
      expect(result.status).toBeLessThan(500);
    }
  });
});
