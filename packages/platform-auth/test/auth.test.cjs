const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, timingSafeEqual } = require('node:crypto');
const auth = require('../dist/index.js');

// Synthetic JWT port: independent signing keys, no environment or accounts DB.
function jwtPort(key) {
  const sign = (claims) => {
    const encoded = [
      Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'),
      Buffer.from(JSON.stringify(claims)).toString('base64url'),
    ].join('.');
    return (
      encoded +
      '.' +
      createHmac('sha256', key).update(encoded).digest('base64url')
    );
  };
  return {
    sign,
    verify(token) {
      const parts = token.split('.');
      if (parts.length !== 3) throw new Error('Invalid JWT');
      const expected = createHmac('sha256', key)
        .update(parts.slice(0, 2).join('.'))
        .digest();
      const received = Buffer.from(parts[2], 'base64url');
      if (
        expected.length !== received.length ||
        !timingSafeEqual(expected, received)
      )
        throw new Error('Invalid signature');
      return JSON.parse(Buffer.from(parts[1], 'base64url'));
    },
  };
}
function fixture(
  application,
  key,
  account = {
    id: 1,
    email: application + '@example.test',
    secret: 'fixture-password',
  },
) {
  const calls = [];
  return {
    calls,
    service: auth.createAuthentication({
      application,
      realm: application,
      repository: {
        findByLogin: async (login) => {
          calls.push(login);
          return login === account.email ? account : null;
        },
      },
      password: { verify: (secret, row) => secret === row.secret },
      jwt: jwtPort(key),
      identity: (row) => ({ subject: row.id, roles: ['member'] }),
      claims: (row) => ({ userId: row.id }),
    }),
  };
}
test('application repositories and signing keys remain independent for identical numeric account IDs', async () => {
  const eevee = fixture('eevee', 'synthetic-eevee-key');
  const espeon = fixture('espeon', 'synthetic-espeon-key');
  const a = await eevee.service.login('eevee@example.test', 'fixture-password');
  const b = await espeon.service.login(
    'espeon@example.test',
    'fixture-password',
  );
  assert.equal(a.principal.subject, b.principal.subject);
  assert.notEqual(a.principal.application, b.principal.application);
  assert.throws(() => espeon.service.verifyToken(a.token), /signature/);
  assert.throws(() => eevee.service.verifyToken(b.token), /signature/);
  assert.deepEqual(eevee.calls, ['eevee@example.test']);
  assert.deepEqual(espeon.calls, ['espeon@example.test']);
  assert.equal(JSON.stringify(a).includes('fixture-password'), false);
});
test('scope mismatch rejects even when a key is accidentally shared', async () => {
  const a = fixture('eevee', 'same-synthetic-key');
  const b = fixture('espeon', 'same-synthetic-key');
  const session = await a.service.login(
    'eevee@example.test',
    'fixture-password',
  );
  assert.throws(
    () => b.service.verifyToken(session.token),
    /another application/,
  );
});
test('wrong password and absent account do not issue a token', async () => {
  const { service } = fixture('eevee', 'synthetic-key');
  assert.equal(
    await service.login('missing@example.test', 'fixture-password'),
    null,
  );
  assert.equal(await service.login('eevee@example.test', 'wrong'), null);
  assert.equal(await service.login(undefined, undefined), null);
});
test('strict contexts reject missing, mismatched realm and partial claims; legacy is explicit', () => {
  const ctx = { application: 'eevee', realm: 'eevee' };
  assert.throws(() => auth.assertTokenContext({}, ctx));
  assert.doesNotThrow(() =>
    auth.assertTokenContext({}, ctx, { allowLegacyUnscoped: true }),
  );
  for (const claims of [
    { application: 'eevee' },
    { realm: 'eevee' },
    { application: 'eevee', realm: 'other' },
  ])
    assert.throws(() =>
      auth.assertTokenContext(claims, ctx, { allowLegacyUnscoped: true }),
    );
});
test('new module permissions deny by default and require a matching application and realm', () => {
  const ctx = { application: 'eevee', realm: 'eevee' };
  const policy = auth.createPermissionPolicy(ctx, {
    'execution:run': ['teacher'],
  });
  const teacher = auth.createPrincipal(ctx, { subject: 1, roles: ['teacher'] });
  assert.equal(policy.allows(teacher, 'execution:run'), true);
  assert.equal(policy.allows(teacher, 'unknown'), false);
  assert.equal(
    auth.createPermissionPolicy(ctx).allows(teacher, 'execution:run'),
    false,
  );
  assert.equal(
    policy.allows(
      auth.createPrincipal(
        { application: 'espeon', realm: 'espeon' },
        { subject: 1, roles: ['teacher'] },
      ),
      'execution:run',
    ),
    false,
  );
  assert.equal(
    policy.allows(
      auth.createPrincipal(
        { application: 'eevee', realm: 'other' },
        { subject: 1, roles: ['teacher'] },
      ),
      'execution:run',
    ),
    false,
  );
  assert.equal(policy.allows(null, 'execution:run'), false);
  assert.equal(
    policy.allows(auth.createPrincipal(ctx, { subject: 1 }), 'execution:run'),
    false,
  );
});
test('explicit permissions cannot introduce an unregistered operation', () => {
  const ctx = { application: 'eevee', realm: 'eevee' };
  const p = auth.createPrincipal(ctx, {
    subject: 1,
    permissions: ['execution:run', 'other'],
  });
  const policy = auth.createPermissionPolicy(ctx, { 'execution:run': [] });
  assert.equal(policy.allows(p, 'execution:run'), true);
  assert.equal(policy.allows(p, 'other'), false);
  assert.equal(auth.roleAllowed('admin', ['admin']), true);
  assert.equal(auth.roleAllowed(undefined, ['admin']), false);
});

test('credential core supports app-owned session hosts and awaits asynchronous password denial', async () => {
  const account = { id: 7 };
  let lookups = 0,
    checks = 0;
  const ports = {
    repository: {
      async findByLogin() {
        lookups++;
        return account;
      },
    },
    password: {
      async verify() {
        checks++;
        return false;
      },
    },
  };
  assert.equal(
    await auth.authenticateCredentials(ports, undefined, 'synthetic'),
    null,
  );
  assert.equal(lookups, 0);
  assert.equal(
    await auth.authenticateCredentials(ports, 'synthetic', 'wrong'),
    null,
  );
  assert.equal(checks, 1);
  ports.password.verify = async () => true;
  assert.equal(
    await auth.authenticateCredentials(ports, 'synthetic', 'correct'),
    account,
  );
});
