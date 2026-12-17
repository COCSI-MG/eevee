const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  LEARNING_MODULE_ASSERTION_HEADER,
  LEARNING_MODULE_CREDENTIAL_HEADER,
  createLearningModuleClient,
} = require('../dist');

const credential = 'module-credential-with-at-least-thirty-two-characters';
const assertion = 'short-lived-user-assertion';

test('client sends workload credential and user assertion only from server configuration', async () => {
  let call;
  const client = createLearningModuleClient({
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
    call.init.headers[LEARNING_MODULE_CREDENTIAL_HEADER],
    credential,
  );
  assert.equal(call.init.headers[LEARNING_MODULE_ASSERTION_HEADER], assertion);
});

test('client rejects an untrusted integration endpoint', () => {
  assert.throws(() =>
    createLearningModuleClient({
      endpoint: 'http://platform-api-service:3000',
      moduleId: 'sql-practice',
      credential,
    }),
  );
});

test('client rejects an unknown module identifier supplied by a JavaScript caller', () => {
  assert.throws(() =>
    createLearningModuleClient({
      endpoint: 'https://platform.example.test/api/v1',
      moduleId: 'unknown-module',
      credential,
    }),
  );
});

test('client permits an explicitly configured in-cluster endpoint only', () => {
  assert.doesNotThrow(() =>
    createLearningModuleClient({
      endpoint: 'http://platform-api-service.default.svc:3000/v1',
      moduleId: 'sql-practice',
      credential,
      allowInsecureHttpForCluster: true,
    }),
  );
});
