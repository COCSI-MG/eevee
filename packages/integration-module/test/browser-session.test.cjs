const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createModuleBrowserSession } = require('../dist');
const fixture = (statuses) => {
  const calls = [];
  let index = 0;
  const client = createModuleBrowserSession({
    moduleId: 'synthetic-exercises',
    fetch: async (path, init) => {
      calls.push({ path, init });
      return new Response('{}', { status: statuses[index++] });
    },
  });
  return { client, calls };
};
test('module browser sessions use same-origin HttpOnly cookies without browser credentials or assertions', async () => {
  const { client, calls } = fixture([200]);
  await client.ensure();
  assert.equal(
    calls[0].path,
    '/api/v1/platform/modules/synthetic-exercises/session',
  );
  assert.equal(calls[0].init.credentials, 'same-origin');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(calls[0].init.headers, undefined);
  for (const prefix of [
    'https://foreign.invalid',
    '//foreign.invalid',
    '/api?x=1',
    '/api#x',
    '/api/%2e%2e/private',
  ])
    assert.throws(() =>
      createModuleBrowserSession({
        moduleId: 'synthetic-exercises',
        apiPrefix: prefix,
      }),
    );
});
test('concurrent callers share one renewal after an expired host cookie and mint a fresh module session', async () => {
  const { client, calls } = fixture([401, 201, 200]);
  await Promise.all([client.ensure(), client.ensure(), client.ensure()]);
  assert.deepEqual(
    calls.map((c) => c.path),
    [
      '/api/v1/platform/modules/synthetic-exercises/session',
      '/api/v1/auth/refresh',
      '/api/v1/platform/modules/synthetic-exercises/session',
    ],
  );
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.body, '{}');
});
test('cross-tab refresh conflict verifies the renewed account before trying the module session once', async () => {
  const { client, calls } = fixture([401, 409, 200, 200]);
  await client.ensure();
  assert.equal(calls[2].path, '/api/v1/auth/me');
  assert.equal(calls.length, 4);
});
test('revocation and failed or still-expired renewals stop without retry loops or task mutations', async () => {
  for (const statuses of [
    [403],
    [401, 401],
    [401, 409, 401],
    [401, 201, 401],
  ]) {
    const { client, calls } = fixture(statuses);
    await assert.rejects(client.ensure(), (e) => [401, 403].includes(e.status));
    assert.equal(calls.length, statuses.length);
    assert.ok(calls.every((c) => !/attempts|seed|authoring/.test(c.path)));
  }
});
