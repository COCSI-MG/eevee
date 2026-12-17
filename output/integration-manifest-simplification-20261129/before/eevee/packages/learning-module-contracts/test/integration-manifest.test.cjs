const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  MODULE_ICON_IDS,
  parseIntegrationManifest,
  integrationHealthPath,
} = require('../dist');
const schema = require('../integration-manifest.schema.json');
const sample = () => ({
  schemaVersion: 1,
  contract: {
    package: '@cocsi-mg/eevee-learning-module-contracts',
    version: '0.2.0',
    activityApiVersion: 1,
  },
  packageDefinitions: { app: '../package.json' },
  moduleDefinition: {
    id: 'science',
    label: 'Science',
    description: 'Experiments',
    icon: 'flask',
    route: '/modules/science/',
    healthPath: '/modules/science/api/healthz',
    status: 'active',
    allowedRoles: ['admin', 'professor', 'aluno'],
  },
  routing: { frontendPort: 3400, backendPort: 3400, preservePrefix: true },
});
test('versioned integration metadata preserves icon and package pointers without sharing mutable input', () => {
  const input = sample(),
    parsed = parseIntegrationManifest(input);
  parsed.moduleDefinition.label = 'Changed';
  assert.equal(input.moduleDefinition.label, 'Science');
  assert.equal(parsed.moduleDefinition.icon, 'flask');
  assert.equal(parsed.packageDefinitions.app, '../package.json');
  assert.deepEqual(schema.properties.moduleDefinition.properties.icon.enum, [
    ...MODULE_ICON_IDS,
  ]);
});
test('backend health follows the module health path and the prefix-preservation routing contract', () => {
  const value = sample();
  assert.equal(
    integrationHealthPath(parseIntegrationManifest(value)),
    '/modules/science/api/healthz',
  );
  value.routing.preservePrefix = false;
  assert.equal(
    integrationHealthPath(parseIntegrationManifest(value)),
    '/healthz',
  );
});
test('manifests reject unknown icons, arbitrary package paths, identity mismatches and literal credential fields', () => {
  for (const modify of [
    (value) =>
      (value.moduleDefinition.icon = 'https://foreign.example/icon.svg'),
    (value) => (value.packageDefinitions.app = '../../../../secret'),
    (value) => (value.moduleDefinition.route = '/modules/another-app/'),
    (value) => (value.schemaVersion = 2),
    (value) => (value.serviceCredential = 'synthetic-private-key'),
    (value) => (value.moduleDefinition.allowedRoles = ['root']),
    (value) => (value.routing.backendPort = 0),
  ]) {
    const value = sample();
    modify(value);
    assert.throws(() => parseIntegrationManifest(value));
  }
});
test('an independent experience is bound to this module and its declared provider scope', () => {
  const value = sample();
  value.experience = {
    id: 'science',
    moduleId: 'science',
    label: 'Open',
    credentialEnv: 'SCIENCE_CREDENTIAL',
    providerIds: ['learning'],
    authoringProviderIds: ['learning'],
    capabilitiesAny: [['native.practice/v1']],
    routePrefix: '/modules/science/',
    routeTemplate: '/modules/science/activity/{activityId}?classId={classId}',
  };
  assert.doesNotThrow(() => parseIntegrationManifest(value));
  value.experience.moduleId = 'foreign';
  assert.throws(() => parseIntegrationManifest(value));
});
