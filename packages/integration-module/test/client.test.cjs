const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  INTEGRATION_MODULE_ASSERTION_HEADER,
  INTEGRATION_MODULE_CREDENTIAL_HEADER,
  createLegacyAssessmentClient,
} = require('../dist/legacy-assessment');

const credential = 'module-credential-with-at-least-thirty-two-characters';
const assertion = 'short-lived-user-assertion';

test('client sends workload credential and user assertion only from server configuration', async () => {
  let call;
  const client = createLegacyAssessmentClient({
    endpoint: 'https://platform.example.test/api/v1',
    moduleId: 'sql-practice',
    credential,
    fetch: async (url, init) => {
      call = { url: String(url), init };
      return new Response(JSON.stringify([]), { status: 200 });
    },
  });
  assert.deepEqual(await client.listCatalog(assertion), []);
  assert.equal(
    call.url,
    'https://platform.example.test/api/v1/module-integration/v1/catalog',
  );
  assert.equal(
    call.init.headers[INTEGRATION_MODULE_CREDENTIAL_HEADER],
    credential,
  );
  assert.equal(call.init.headers[INTEGRATION_MODULE_ASSERTION_HEADER], assertion);
});

test('client rejects an untrusted integration endpoint', () => {
  assert.throws(() =>
    createLegacyAssessmentClient({
      endpoint: 'http://platform-api-service:3000',
      moduleId: 'sql-practice',
      credential,
    }),
  );
});

test('client rejects an unknown module identifier supplied by a JavaScript caller', () => {
  assert.throws(() =>
    createLegacyAssessmentClient({
      endpoint: 'https://platform.example.test/api/v1',
      moduleId: 'unknown-module',
      credential,
    }),
  );
});

test('client permits an explicitly configured in-cluster endpoint only', () => {
  assert.doesNotThrow(() =>
    createLegacyAssessmentClient({
      endpoint: 'http://platform-api-service.default.svc:3000/v1',
      moduleId: 'sql-practice',
      credential,
      allowInsecureHttpForCluster: true,
    }),
  );
});

test('client sends a practice attempt payload for a module-graded activity', async () => {
  let call;
  const client = createLegacyAssessmentClient({
    endpoint: 'https://platform.example.test/api/v1',
    moduleId: 'terraform-ansible-practice',
    credential,
    fetch: async (url, init) => {
      call = { url: String(url), init };
      return new Response(JSON.stringify({ id: '1', attempt: 1, createdAt: '', score: 0.8 }), {
        status: 200,
      });
    },
  });
  const payload = { kind: 'practice', score: 0.8, passes: 4, fails: 1, report: 'terraform apply: 4/5 checks passed' };
  await client.submitAttempt(
    '11111111-1111-1111-1111-111111111111',
    assertion,
    payload,
    'idem-key-0123456789012345',
  );
  assert.equal(
    call.url,
    'https://platform.example.test/api/v1/module-integration/v1/activities/11111111-1111-1111-1111-111111111111/attempts',
  );
  assert.deepEqual(JSON.parse(call.init.body), payload);
});
