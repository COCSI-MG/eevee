import { test } from 'node:test';
import assert from 'node:assert/strict';
import contracts from '@cocsi-mg/eevee-learning-module-contracts';
import { activityHostConfig } from './activity-host-config.js';
const env = { ENV: 'local', NODE_ENV: 'development', EEVEE_ACTIVITY_ALLOW_LOCAL_HTTP: 'true',
  EEVEE_ACTIVITY_HOST_URL: 'http://127.0.0.1:3010/v1/activity-integration/v1',
  EEVEE_ACTIVITY_CREDENTIAL: 'synthetic-credential-at-least-thirty-two-bytes' };
const client = values => contracts.createActivityHostClient({ ...activityHostConfig(values), contentProjectors: new Map() });
test('local ESPEON callbacks require an explicit opt-in and never enable HTTP in production', () => {
  assert.doesNotThrow(() => client(env));
  for (const values of [{ ...env, EEVEE_ACTIVITY_ALLOW_LOCAL_HTTP: 'false' },
    { ...env, ENV: 'production' }, { ...env, NODE_ENV: 'production' },
    { ...env, EEVEE_ACTIVITY_HOST_URL: 'http://192.168.1.2:3010/v1' }])
    assert.throws(() => client(values));
});
