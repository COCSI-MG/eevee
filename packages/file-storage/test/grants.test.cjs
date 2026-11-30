const assert = require('node:assert/strict');
const { test } = require('node:test');
const { issueFileStorageGrant, verifyFileStorageGrant } = require('../dist');

const secret = 'a-tested-storage-secret-with-at-least-thirty-two-characters';
const scope = 'eevee-u1-a1';

test('issues and verifies a bounded workspace grant', () => {
  const token = issueFileStorageGrant({ secret, scope, now: 100 });
  const grant = verifyFileStorageGrant(
    secret,
    token,
    scope,
    'write',
    undefined,
    101,
  );
  assert.equal(grant.scope, scope);
  assert.deepEqual(grant.permissions, ['read', 'write']);
});

test('rejects tampered, wrong-scope and overlong grants', () => {
  const token = issueFileStorageGrant({ secret, scope, now: 100 });
  assert.throws(() =>
    verifyFileStorageGrant(secret, `${token}x`, scope, 'read', undefined, 101),
  );
  assert.throws(() =>
    verifyFileStorageGrant(
      secret,
      token,
      'eevee-u2-a1',
      'read',
      undefined,
      101,
    ),
  );
  assert.throws(() =>
    issueFileStorageGrant({ secret, scope, ttlSeconds: 301 }),
  );
});

test('binds a worker grant to exactly one snapshot', () => {
  const snapshotId = 'a'.repeat(64);
  const token = issueFileStorageGrant({
    secret,
    scope,
    permissions: ['read'],
    snapshotId,
    now: 100,
  });
  assert.equal(
    verifyFileStorageGrant(secret, token, scope, 'read', snapshotId, 101)
      .snapshotId,
    snapshotId,
  );
  assert.throws(() =>
    verifyFileStorageGrant(secret, token, scope, 'read', 'b'.repeat(64), 101),
  );
});
