import { UserRole } from 'src/user/user-role';
import { PlatformModulesController } from './platform-modules.controller';
import {
  findEnabledPlatformModule,
  visiblePlatformModules,
  platformModuleDefinitions,
} from './module-registry';

describe('platform module registry', () => {
  it('only exposes reviewed active modules that are enabled', () => {
    expect(visiblePlatformModules(UserRole.STUDENT, 'espeon')).toEqual([
      expect.objectContaining({ id: 'espeon', route: '/modules/espeon/' }),
    ]);
  });

  it('cannot enable a planned module just by adding a flag', () => {
    expect(
      findEnabledPlatformModule('sql-practice', 'sql-practice'),
    ).toBeUndefined();
  });

  it('keeps the registration-derived backend health endpoint out of the public module list', () => {
    const registration = {
      ...platformModuleDefinitions().find(
        (module) => module.id === 'ninetails',
      ),
      healthEndpoint:
        'http://private-backend.synthetic.svc:3100/ninetails/api/healthz',
    };
    const values = {
      PLATFORM_MODULES_ENABLED: 'ninetails',
      PLATFORM_MODULE_DEFINITIONS_JSON: JSON.stringify([registration]),
    };
    const controller = new PlatformModulesController(
      { get: (key) => values[key] } as any,
      {} as any,
    );
    const result = controller.list({ user: { role: UserRole.STUDENT } } as any);
    expect(result[0].id).toBe('ninetails');
    expect(result[0]).not.toHaveProperty('healthEndpoint');
    expect(JSON.stringify(result)).not.toContain('private-backend');
  });

  it('accepts reviewed built-in presentation while preserving identity, routes and roles', () => {
    const base = platformModuleDefinitions().find(
      (module) => module.id === 'ninetails',
    )!;
    const definition = { ...base, label: 'Workspace', icon: 'code' };
    expect(
      platformModuleDefinitions(JSON.stringify([definition])).find(
        (module) => module.id === 'ninetails',
      ),
    ).toMatchObject({ label: 'Workspace', icon: 'code', route: '/ninetails/' });
    for (const invalid of [
      { ...definition, route: '/modules/ninetails/' },
      { ...definition, allowedRoles: [UserRole.ADMIN] },
      { ...definition, icon: 'https://remote.example/icon.svg' },
    ])
      expect(() =>
        platformModuleDefinitions(JSON.stringify([invalid])),
      ).toThrow();
    expect(() =>
      platformModuleDefinitions(JSON.stringify([definition, definition])),
    ).toThrow();
  });

  it('accepts an explicit health path within the module API and rejects paths outside it', () => {
    const base = platformModuleDefinitions().find(
      (module) => module.id === 'ninetails',
    )!;
    const definition = { ...base, healthPath: '/ninetails/api/ready' };
    expect(
      platformModuleDefinitions(JSON.stringify([definition])).find(
        (module) => module.id === 'ninetails',
      )?.healthPath,
    ).toBe('/ninetails/api/ready');
    for (const healthPath of [
      '/other/api/ready',
      '/ninetails/api/../private',
      '/ninetails/api/ready?token=secret',
      'https://other.test/healthz',
    ]) {
      expect(() =>
        platformModuleDefinitions(JSON.stringify([{ ...base, healthPath }])),
      ).toThrow();
    }
  });
});
