const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  MODULE_ICON_IDS,
  parseIntegrationManifest,
  integrationRoute,
  integrationHealthPath,
  integrationLaunchPath,
  integrationCredentialEnv,
} = require('../dist');
const schema = require('../integration-manifest.schema.json');
const sample = () => ({
  version: 1,
  id: 'science',
  label: 'Science',
  description: 'Experiments',
  icon: 'flask',
  taskType: 'exercise',
  launch: 'activity/{activityId}?classId={classId}',
});

test('a module needs seven fields and health is optional; routing, credentials and package references are not author input', () => {
  const input = sample(),
    parsed = parseIntegrationManifest(input);
  assert.deepEqual(schema.required, Object.keys(input));
  assert.equal(Object.keys(schema.properties).length, 8);
  assert.equal(schema.required.includes('health'), false);
  assert.equal(schema.properties.health.default, 'api/healthz');
  assert.deepEqual(schema.properties.icon.enum, [...MODULE_ICON_IDS]);
  parsed.label = 'Changed';
  assert.equal(input.label, 'Science');
  assert.equal(integrationRoute(parsed.id), '/modules/science/');
  assert.equal(
    integrationHealthPath('/modules/science/'),
    '/modules/science/api/healthz',
  );
  assert.equal(integrationHealthPath('/modules/science/', false), '/healthz');
  assert.equal(
    integrationCredentialEnv('science-lab'),
    'INTEGRATION_MODULE_SCIENCE_LAB_SERVICE_CREDENTIAL',
  );
});

test('explicit health paths override the convention and use the same backend prefix handling', () => {
  const manifest = parseIntegrationManifest({
    ...sample(),
    health: 'api/ready',
  });
  assert.equal(manifest.health, 'api/ready');
  assert.equal(
    integrationHealthPath('/modules/science/', true, manifest.health),
    '/modules/science/api/ready',
  );
  assert.equal(
    integrationHealthPath('/modules/science/', false, manifest.health),
    '/ready',
  );
  assert.equal(parseIntegrationManifest(sample()).health, undefined);
  assert.equal(
    integrationHealthPath('/modules/science/', true, undefined),
    '/modules/science/api/healthz',
  );
  for (const health of [
    undefined,
    null,
    false,
    '',
    '/healthz',
    'https://other.test/healthz',
    '//other.test/healthz',
    'api/../private',
    'api/%2e%2e/private',
    'api/ready?key=secret',
    'api/ready#fragment',
    'api/{activityId}',
    'api\\ready',
    'api/ready\n',
  ]) {
    assert.throws(
      () => parseIntegrationManifest({ ...sample(), health }),
      /health/,
    );
  }
});
test('launch is composed once from the module mount and accepts only activity/class placeholders', () => {
  const manifest = parseIntegrationManifest(sample());
  assert.equal(
    integrationLaunchPath(manifest),
    '/modules/science/activity/{activityId}?classId={classId}',
  );
  assert.equal(
    integrationLaunchPath(
      { ...manifest, launch: 'assignment/{activityId}' },
      '/ninetails/',
    ),
    '/ninetails/assignment/{activityId}',
  );
  for (const launch of [
    'https://foreign.test/',
    '//foreign.test/',
    '/another-module',
    '../escape',
    'x/../escape',
    '%2e%2e/escape',
    'x\\escape',
    'activity/{providerId}',
    'activity/{activityId',
    'activity/{secret}',
    'activity/{activityId}#secret',
  ]) {
    assert.throws(
      () => parseIntegrationManifest({ ...sample(), launch }),
      /launch/,
    );
  }
});
test('configuration errors explain the exact field instead of returning a generic invalid-manifest message', () => {
  const input = sample();
  delete input.launch;
  assert.throws(
    () => parseIntegrationManifest(input),
    /Missing integration field: launch/,
  );
  assert.throws(
    () => parseIntegrationManifest({ ...sample(), version: 2 }),
    /version: 1/,
  );
  assert.throws(
    () => parseIntegrationManifest({ ...sample(), taskType: 'anything' }),
    /project.*sql.*exercise/,
  );
  assert.throws(
    () =>
      parseIntegrationManifest({
        ...sample(),
        icon: 'https://foreign.test/icon',
      }),
    /icon must be/,
  );
  assert.throws(
    () => parseIntegrationManifest({ ...sample(), id: '../other' }),
    /lowercase slug/,
  );
  for (const field of [
    'contract',
    'packageDefinitions',
    'allowedRoles',
    'provider',
    'routing',
    'capabilities',
  ]) {
    assert.throws(
      () => parseIntegrationManifest({ ...sample(), [field]: {} }),
      new RegExp(`Unknown integration field: ${field}`),
    );
  }
});
