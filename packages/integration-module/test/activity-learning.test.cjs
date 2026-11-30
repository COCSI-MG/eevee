const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createIntegrationModuleClient } = require('../dist');

test('server-only assessment port uses the same workload/audience boundary and a closed operation list', async () => {
  const calls = [];
  const client = createIntegrationModuleClient({
    endpoint: 'https://eevee.example.test/v1/activity-integration/v1',
    moduleId: 'synthetic-exercises',
    credential: 'synthetic-dedicated-credential-over-32-bytes',
    contentProjectors: new Map(),
    fetch: async (url, init) => {
      calls.push({ url, init });
      return Response.json({ accepted: true });
    },
  });
  const body = { classId: '11', preview: true, activities: [] };
  assert.deepEqual(
    await client.learning('seed', body, 'short-audience-assertion'),
    { accepted: true },
  );
  assert.equal(
    calls[0].url,
    'https://eevee.example.test/v1/activity-integration/v1/seed',
  );
  assert.equal(
    calls[0].init.headers['X-EEVEE-Integration-Module'],
    'synthetic-exercises',
  );
  assert.equal(
    calls[0].init.headers['X-EEVEE-Module-Assertion'],
    'short-audience-assertion',
  );
  assert.equal(calls[0].init.redirect, 'error');
  assert.deepEqual(JSON.parse(calls[0].init.body), body);
  await assert.rejects(
    () => client.learning('../principal', {}, 'short-audience-assertion'),
    /Invalid assessment operation/,
  );
  assert.equal(calls.length, 1);
});

test('authoring uses the workload/assertion boundary and rejects unregistered operations', async () => {
  const calls = [];
  const client = createIntegrationModuleClient({
    endpoint: 'https://eevee.example.test/v1/activity-integration/v1',
    moduleId: 'sql-lab',
    credential: 'synthetic-workload-credential-over-32-bytes',
    contentProjectors: new Map(),
    fetch: async (url, init) => {
      calls.push({ url, init });
      return Response.json({ id: 'binding' });
    },
  });
  const body = { classId: '30', externalId: 'list', published: true };
  await client.authoring('binding-save', body, 'audience-assertion');
  assert.equal(
    calls[0].url,
    'https://eevee.example.test/v1/activity-integration/v1/authoring/binding-save',
  );
  assert.equal(calls[0].init.headers['X-EEVEE-Integration-Module'], 'sql-lab');
  assert.equal(
    calls[0].init.headers['X-EEVEE-Module-Assertion'],
    'audience-assertion',
  );
  assert.deepEqual(JSON.parse(calls[0].init.body), body);
  assert.throws(
    () => client.authoring('../principal', {}, 'audience-assertion'),
    /Invalid authoring operation/,
  );
  assert.equal(calls.length, 1);
});
