import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDescriptor,
  TrustedExtensionRegistry,
  ExtensionPolicyError,
} from '../dist/index.js';
const descriptor = (moduleId = 'sql-lab', extra = {}) => ({
  schemaVersion: 1,
  applicationId: 'espeon',
  moduleId,
  version: '1.0.0',
  capabilities: ['execution.batch'],
  permissions: [`espeon:${moduleId}:execute`],
  requires: [],
  ...extra,
});
const policy = {
  applicationId: 'espeon',
  allowedCapabilities: ['execution.batch'],
  allowedPermissions: ['espeon:sql-lab:execute', 'espeon:reports:execute'],
};
const grants = {
  capabilities: ['execution.batch'],
  permissions: ['espeon:sql-lab:execute'],
};

test('unknown contract major, capability, fields and foreign permissions fail closed', () => {
  for (const input of [
    descriptor('sql-lab', { schemaVersion: 2 }),
    descriptor('sql-lab', { capabilities: ['execution.interactive'] }),
    descriptor('sql-lab', { installHook: 'run-me' }),
    descriptor('sql-lab', { permissions: ['eevee:sql-lab:execute'] }),
    descriptor('sql-lab', { permissions: ['espeon:other:execute'] }),
    descriptor('sql-lab', { version: '1' }),
    descriptor('sql-lab', { requires: [{ moduleId: 'sql-lab', major: 1 }] }),
  ]) {
    assert.throws(() => validateDescriptor(input), ExtensionPolicyError);
  }
});
test('registration snapshots metadata and requires an explicit host policy', () => {
  const input = descriptor();
  assert.throws(
    () =>
      new TrustedExtensionRegistry({ applicationId: 'espeon' }).registerTrusted(
        input,
      ),
    /host policy/,
  );
  const registry = new TrustedExtensionRegistry(policy);
  const registered = registry.registerTrusted(input);
  input.capabilities.push('execution.interactive');
  input.permissions.length = 0;
  assert.deepEqual(registered.capabilities, ['execution.batch']);
  assert.deepEqual(registered.permissions, ['espeon:sql-lab:execute']);
  assert.throws(() => registered.capabilities.push('ui.navigation'), TypeError);
  assert.throws(
    () => registry.registerTrusted(descriptor()),
    /already registered/,
  );
  assert.throws(
    () =>
      registry.registerTrusted(
        descriptor('reports', { applicationId: 'eevee', permissions: [] }),
      ),
    /Application mismatch/,
  );
});
test('no ambient grants and privilege escalation through extra grants is denied', () => {
  const registry = new TrustedExtensionRegistry(policy);
  registry.registerTrusted(descriptor());
  const empty = registry.enable('sql-lab');
  assert.throws(() => empty.assertCapability('execution.batch'), /not granted/);
  assert.throws(
    () => empty.assertPermission('espeon:sql-lab:execute'),
    /not granted/,
  );
  assert.throws(
    () => registry.enable('sql-lab', { capabilities: ['ui.navigation'] }),
    /exceeds/,
  );
  assert.throws(
    () =>
      registry.enable('sql-lab', { permissions: ['espeon:reports:execute'] }),
    /exceeds/,
  );
  assert.throws(() => registry.enable('unknown', grants), /Unknown module/);
});
test('enable grants are scoped, disable and regrant revoke old handles permanently', () => {
  const registry = new TrustedExtensionRegistry(policy);
  registry.registerTrusted(descriptor());
  let handle = registry.enable('sql-lab', grants);
  handle.assertCapability('execution.batch');
  handle.assertPermission('espeon:sql-lab:execute');
  assert.throws(
    () => handle.assertPermission('eevee:sql-lab:execute'),
    /not granted/,
  );
  assert.deepEqual(registry.disable('sql-lab'), ['sql-lab']);
  assert.throws(() => handle.assertCapability('execution.batch'), /revoked/);
  const next = registry.enable('sql-lab', grants);
  assert.throws(
    () => handle.assertPermission('espeon:sql-lab:execute'),
    /revoked/,
  );
  handle = next;
  registry.enable('sql-lab', grants);
  assert.throws(() => handle.assertCapability('execution.batch'), /revoked/);
  assert.equal(registry.list()[0].enabled, true);
});
test('unknown dependency/major and disabled requirements are denied; revocation cascades', () => {
  const registry = new TrustedExtensionRegistry(policy);
  const reports = descriptor('reports', {
    requires: [{ moduleId: 'sql-lab', major: 1 }],
  });
  assert.throws(() => registry.registerTrusted(reports), /Unknown required/);
  registry.registerTrusted(descriptor());
  assert.throws(
    () =>
      registry.registerTrusted(
        descriptor('reports', {
          requires: [{ moduleId: 'sql-lab', major: 2 }],
        }),
      ),
    /unsupported dependency major/,
  );
  registry.registerTrusted(reports);
  assert.throws(() => registry.enable('reports'), /disabled/);
  registry.enable('sql-lab', grants);
  const child = registry.enable('reports', {
    capabilities: ['execution.batch'],
    permissions: ['espeon:reports:execute'],
  });
  assert.deepEqual(registry.disable('sql-lab'), ['sql-lab', 'reports']);
  assert.throws(() => child.assertCapability('execution.batch'), /revoked/);
  registry.enable('sql-lab', grants);
  assert.throws(() => child.assertCapability('execution.batch'), /revoked/);
  assert.equal(
    registry.list().find((x) => x.descriptor.moduleId === 'reports').enabled,
    false,
  );
});
