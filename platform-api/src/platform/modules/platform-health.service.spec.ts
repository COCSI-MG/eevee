import { UserRole } from 'src/user/user-role';
import { PlatformHealthService } from './platform-health.service';
import { PlatformHealthController } from './platform-health.module';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { platformModuleDefinitions } from './module-registry';

const privateMarker = 'synthetic-private-key-or-error-detail';
function fixture(overrides = {}) {
  const values: Record<string, string> = {
    ENV: 'local',
    FRONT_URL: 'http://frontend.synthetic.svc',
    PLATFORM_MODULE_DEFINITIONS_JSON: JSON.stringify(
      platformModuleDefinitions()
        .filter((module) => module.status === 'active')
        .map((module) => ({
          ...module,
          healthEndpoint:
            module.id === 'ninetails'
              ? 'http://ninetails.synthetic.svc/ninetails/api/healthz'
              : 'http://espeon.synthetic.svc/healthz',
        })),
    ),
    PLATFORM_MODULES_ENABLED: 'ninetails,espeon',
    ACTIVITY_PROVIDERS_JSON: JSON.stringify([
      { moduleId: 'espeon', credentialEnv: 'ESPEON_CREDENTIAL' },
    ]),
    ESPEON_CREDENTIAL: privateMarker.repeat(2),
    EEVEE_STORAGE_URL: 'http://storage.synthetic.svc',
    RUNNER_HEALTH_URL: 'http://runner.synthetic.svc/health',
    ...overrides,
  };
  const config = { get: jest.fn((key: string) => values[key]) };
  const database = {
    isInitialized: true,
    query: jest.fn(async () => [{ value: 1 }]),
  };
  const redis = {
    status: 'ready',
    info: jest.fn(async () => 'redis_version:synthetic'),
  };
  const sessions = { isConfigured: jest.fn(() => true) };
  const service = new PlatformHealthService(
    config as any,
    database as any,
    { client: Promise.resolve(redis) } as any,
    sessions as any,
  );
  return { values, config, database, redis, sessions, service };
}
beforeEach(() => {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ status: 'ok' }),
  } as Response);
});
afterEach(() => jest.restoreAllMocks());

it('checks dependency health without inventing enabled modules and caches shared probes', async () => {
  const f = fixture({ PLATFORM_MODULES_ENABLED: '' });
  const [first, second] = await Promise.all([
    f.service.status(UserRole.STUDENT),
    f.service.status(UserRole.TEACHER),
  ]);
  expect(first.modules.map((module) => [module.id, module.enabled])).toEqual([
    ['ninetails', false],
    ['espeon', false],
  ]);
  expect(first.services.every((service) => service.state === 'ready')).toBe(
    true,
  );
  expect(second.services).toEqual(first.services);
  expect(f.database.query).toHaveBeenCalledTimes(1);
  expect(f.database.query).toHaveBeenCalledWith('SELECT 1');
  expect(f.redis.info).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    new URL('http://storage.synthetic.svc/health'),
    expect.objectContaining({ redirect: 'error' }),
  );
});
it('reports separate configuration/dependency failures without disclosing error bodies or keys', async () => {
  const f = fixture({
    PLATFORM_MODULES_ENABLED: 'espeon',
    ESPEON_CREDENTIAL: '',
    EEVEE_STORAGE_URL: '',
    RUNNER_HEALTH_URL: '',
  });
  f.database.query.mockRejectedValueOnce(new Error(privateMarker));
  f.redis.status = 'end';
  const result = await f.service.status(UserRole.STUDENT);
  expect(result.modules.find((module) => module.id === 'espeon')).toMatchObject(
    { enabled: true, configured: false },
  );
  expect(result.services).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'database', state: 'unavailable' }),
      expect.objectContaining({ id: 'redis', state: 'unavailable' }),
      expect.objectContaining({ id: 'storage', state: 'not-configured' }),
      expect.objectContaining({ id: 'runner', state: 'not-configured' }),
    ]),
  );
  expect(JSON.stringify(result)).not.toContain(privateMarker);
  expect(fetch).not.toHaveBeenCalled();
});
it('requires a JSON health handshake, rejecting successful HTML fallbacks', async () => {
  (fetch as jest.Mock).mockResolvedValue({
    ok: true,
    json: async () => {
      throw Error('HTML fallback');
    },
  });
  const result = await fixture().service.status(UserRole.STUDENT);
  expect(
    result.services
      .filter((service) => ['storage', 'runner'].includes(service.id))
      .every((service) => service.state === 'unavailable'),
  ).toBe(true);
});
it('filters reviewed modules by current role and never exposes local process diagnostics', async () => {
  const module = {
    id: 'staff-tools',
    label: 'Staff',
    description: '',
    route: '/modules/staff-tools/',
    healthPath: '/modules/staff-tools/api/healthz',
    status: 'active',
    allowedRoles: [UserRole.ADMIN],
  };
  const f = fixture({
    ENV: 'production',
    PLATFORM_MODULE_DEFINITIONS_JSON: JSON.stringify([module]),
  });
  expect(
    (await f.service.status(UserRole.STUDENT)).modules.some(
      (item) => item.id === 'staff-tools',
    ),
  ).toBe(false);
  const admin = await f.service.status(UserRole.ADMIN);
  expect(admin.modules.some((item) => item.id === 'staff-tools')).toBe(true);
  expect(admin).not.toHaveProperty('localHealthPath');
});
it('checks enabled backends directly from the API without the frontend proxy and caches results', async () => {
  const f = fixture();
  const result = await f.service.status(UserRole.STUDENT);
  expect(result.modules.every((module) => module.state === 'ready')).toBe(true);
  expect(JSON.stringify(result)).not.toContain('synthetic.svc');
  expect(result.modules.every((module) => !('healthEndpoint' in module))).toBe(
    true,
  );
  for (const target of [
    'http://ninetails.synthetic.svc/ninetails/api/healthz',
    'http://espeon.synthetic.svc/healthz',
  ]) {
    expect(fetch).toHaveBeenCalledWith(
      new URL(target),
      expect.objectContaining({ redirect: 'error' }),
    );
  }
  await f.service.status(UserRole.TEACHER);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(
    (fetch as jest.Mock).mock.calls.every(
      ([url]) => url.hostname !== 'frontend.synthetic.svc',
    ),
  ).toBe(true);
});
it('reports a stopped module independently and rejects a successful HTML fallback', async () => {
  (fetch as jest.Mock).mockImplementation(async (url: URL) => ({
    ok: true,
    json: async () => {
      if (url.hostname === 'espeon.synthetic.svc') throw Error('HTML fallback');
      return { status: 'ok' };
    },
  }));
  const result = await fixture().service.status(UserRole.STUDENT);
  expect(
    result.modules.find((module) => module.id === 'ninetails')?.state,
  ).toBe('ready');
  expect(result.modules.find((module) => module.id === 'espeon')?.state).toBe(
    'unavailable',
  );
  expect(result.services.every((service) => service.state === 'ready')).toBe(
    true,
  );
});
it('keeps the core ready when every enabled optional backend refuses connections', async () => {
  (fetch as jest.Mock).mockImplementation(async (url: URL) => {
    if (
      ['ninetails.synthetic.svc', 'espeon.synthetic.svc'].includes(url.hostname)
    ) {
      throw Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
      });
    }
    return { ok: true, json: async () => ({ status: 'ok' }) };
  });
  const result = await fixture().service.status(UserRole.STUDENT);
  expect(result.services.every((service) => service.state === 'ready')).toBe(
    true,
  );
  expect(result.modules.every((module) => module.state === 'unavailable')).toBe(
    true,
  );
  expect(JSON.stringify(result)).not.toContain('ECONNREFUSED');
});
it('does not probe unconfigured optional health targets or fall back to the frontend', async () => {
  const result = await fixture({
    PLATFORM_MODULE_DEFINITIONS_JSON: '',
    PLATFORM_MODULE_HEALTH_URLS_JSON: '',
  }).service.status(UserRole.STUDENT);
  expect(
    result.modules.every((module) => module.state === 'not-configured'),
  ).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('retains explicit legacy operator overrides without requiring a separate health map', async () => {
  await fixture({
    PLATFORM_MODULE_HEALTH_URLS_JSON: JSON.stringify({
      ninetails: 'http://override.synthetic.svc/ready',
    }),
  }).service.status(UserRole.STUDENT);
  expect(fetch).toHaveBeenCalledWith(
    new URL('http://override.synthetic.svc/ready'),
    expect.anything(),
  );
});
it('keeps the status endpoint authenticated and delegates only the current role', async () => {
  expect(Reflect.getMetadata('__guards__', PlatformHealthController)).toContain(
    JwtAuthGuard,
  );
  const health = { status: jest.fn(async () => ({})) };
  const controller = new PlatformHealthController(health as any);
  await controller.status({ user: { role: UserRole.STUDENT } } as any);
  expect(health.status).toHaveBeenCalledWith(UserRole.STUDENT);
});
