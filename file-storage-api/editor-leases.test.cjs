const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { createServer } = require('./dist/server.js');
const { issueGrant } = require('./dist/grants.js');
const { Store, hash } = require('./dist/store.js');

const secret = 'synthetic-editor-lease-storage-secret-at-least-thirty-two-bytes';
const scope = 'eevee-u1-a11';
const otherScope = 'eevee-u2-a11';

async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eevee-editor-leases-'));
  // Use the real Store durability preflight and atomic filesystem writer.
  // These integrations run on Linux; no Windows filesystem shim is installed.
  const { server, store } = createServer({ root, secret });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const token = issueGrant(secret, scope);
  const request = (resource, init = {}, grant = token) => fetch(`${origin}/v1/${resource}`, {
    ...init, headers: { Authorization: `Bearer ${grant}`, ...init.headers },
  });
  const lease = (body, grant = token, target = scope) => request(`${target}/lease`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, grant);
  const release = (owner, grant = token, target = scope) => request(`${target}/lease`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner }) }, grant);
  const save = (revision, files = {}, owner, grant = token, target = scope) => request(`${target}/workspace`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(revision), ...(owner === undefined ? {} : { 'X-EEVEE-Editor-Lease': owner }) }, body: JSON.stringify({ files }),
  }, grant);
  return { root, store, server, token, request, lease, release, save };
}

test('active Ninetails lease rejects another EEVEE editor and legacy writer without changing source', async t => {
  const f = await fixture(t); const ninetailsOwner = randomUUID(), eeveeOwner = randomUUID();
  const bytes = Buffer.from('const preserved = "synthetic source";'); const digest = hash(bytes);
  f.store.putBlob(scope, digest, bytes);
  const files = { 'index.ts': { digest, size: bytes.length } };
  f.store.saveWorkspace(scope, 0, files);
  const acquired = await f.lease({ owner: ninetailsOwner, experience: 'ninetails', ttlSeconds: 90 });
  assert.equal(acquired.status, 200);
  const dto = await acquired.json(); assert.deepEqual(Object.keys(dto).sort(), ['experience', 'expiresAt']); assert.equal(dto.experience, 'ninetails');
  assert.equal((await f.lease({ owner: eeveeOwner, experience: 'eevee', ttlSeconds: 90 })).status, 409);
  assert.equal((await f.lease({ owner: ninetailsOwner, experience: 'eevee', ttlSeconds: 90 })).status, 409);
  assert.equal((await f.save(1, {}, eeveeOwner)).status, 409);
  assert.equal((await f.save(1, {})).status, 409);
  assert.equal((await f.release(eeveeOwner)).status, 409);
  assert.deepEqual(f.store.workspace(scope).files, files); assert.equal(f.store.workspace(scope).revision, 1);
  assert.deepEqual(f.store.getBlob(scope, digest), bytes);
  assert.equal((await f.save(1, files, ninetailsOwner)).status, 200);
});

test('updated EEVEE CAS writer acquires and renews a lease and Ninetails waits for explicit release', async t => {
  const f = await fixture(t); const eeveeOwner = randomUUID(), ninetailsOwner = randomUUID();
  assert.equal((await f.save(0, {}, eeveeOwner)).status, 200);
  const leaseFile = path.join(f.root, 'scopes', scope, 'editor-lease.json');
  const first = JSON.parse(fs.readFileSync(leaseFile, 'utf8'));
  assert.equal(first.experience, 'eevee'); assert.equal(first.owner, eeveeOwner);
  assert.equal((await f.lease({ owner: ninetailsOwner, experience: 'ninetails', ttlSeconds: 90 })).status, 409);
  assert.equal((await f.save(1, {}, eeveeOwner)).status, 200);
  const renewed = JSON.parse(fs.readFileSync(leaseFile, 'utf8')); assert.ok(renewed.expiresAt >= first.expiresAt);
  assert.equal((await f.save(2, {})).status, 409);
  assert.equal((await f.release(eeveeOwner)).status, 200);
  assert.equal((await f.lease({ owner: ninetailsOwner, experience: 'ninetails', ttlSeconds: 90 })).status, 200);
  assert.equal((await f.save(2, {}, eeveeOwner)).status, 409);
  assert.equal((await f.save(2, {}, ninetailsOwner)).status, 200);
});

test('lease endpoints enforce scoped write grants for acquisition and release', async t => {
  const f = await fixture(t); const owner = randomUUID(); const body = { owner, experience: 'ninetails', ttlSeconds: 90 };
  assert.equal((await f.lease(body, '')).status, 403);
  assert.equal((await f.lease(body, issueGrant(secret, scope, ['read']))).status, 403);
  assert.equal((await f.lease(body, issueGrant(secret, otherScope))).status, 403);
  assert.equal((await f.lease(body, f.token, otherScope)).status, 403);
  assert.equal((await f.lease(body)).status, 200);
  assert.equal((await f.release(owner, issueGrant(secret, scope, ['read']))).status, 403);
  assert.equal((await f.release(owner, issueGrant(secret, otherScope))).status, 403);
  assert.equal((await f.release(owner, f.token, otherScope)).status, 403);
  assert.equal((await f.save(0, {})).status, 409);
});

test('lease ownership and releases cannot cross storage scopes even with separate valid credentials', async t => {
  const f = await fixture(t); const first = randomUUID(), second = randomUUID(); const otherToken = issueGrant(secret, otherScope);
  assert.equal((await f.lease({ owner: first, experience: 'ninetails', ttlSeconds: 90 })).status, 200);
  assert.equal((await f.lease({ owner: second, experience: 'eevee', ttlSeconds: 90 }, otherToken, otherScope)).status, 200);
  assert.equal((await f.release(first, otherToken, otherScope)).status, 409);
  assert.equal((await f.release(second)).status, 409);
  assert.equal((await f.release(second, otherToken, otherScope)).status, 200);
  assert.equal((await f.save(0, {})).status, 409);
  assert.equal((await f.release(first)).status, 200);
  assert.equal((await f.save(0, {})).status, 200);
});

test('lease API strictly validates UUID owner, exact experience and bounded integral TTL', async t => {
  const f = await fixture(t); const valid = { owner: randomUUID(), experience: 'ninetails', ttlSeconds: 90 };
  for (const patch of [
    { owner: undefined }, { owner: 'not-a-uuid' }, { owner: '-'.repeat(36) }, { owner: 1 },
    { experience: 'unknown' }, { experience: ['eevee'] }, { experience: null },
    { ttlSeconds: 14 }, { ttlSeconds: 121 }, { ttlSeconds: 90.5 }, { ttlSeconds: '90' }, { ttlSeconds: undefined }, { unexpected: true },
  ]) {
    const response = await f.lease({ ...valid, ...patch }); assert.equal(response.status, 400, JSON.stringify(patch));
  }
  for (const body of ['null', '[]', '{', '{}']) assert.equal((await f.request(`${scope}/lease`, { method: 'POST', body })).status, 400);
  for (const body of ['{}', '{"owner":"not-a-uuid"}', JSON.stringify({ owner: valid.owner, unexpected: true }), 'null', '[]']) assert.equal((await f.request(`${scope}/lease`, { method: 'DELETE', body })).status, 400, body);
  assert.equal(f.store.workspace(scope).revision, 0);
});

test('lease request limit applies to known and chunked bodies without creating a lease', async t => {
  const f = await fixture(t); const owner = randomUUID();
  const oversized = JSON.stringify({ owner, experience: 'ninetails', ttlSeconds: 90 }).padEnd(1025);
  assert.equal((await f.request(`${scope}/lease`, { method: 'POST', body: oversized })).status, 413);
  const chunked = await f.request(`${scope}/lease`, { method: 'POST', body: Readable.from([oversized.slice(0, 1024), oversized.slice(1024)]), duplex: 'half' });
  assert.equal(chunked.status, 413);
  const deletion = JSON.stringify({ owner }).padEnd(1025);
  assert.equal((await f.request(`${scope}/lease`, { method: 'DELETE', body: deletion })).status, 413);
  assert.equal(fs.existsSync(path.join(f.root, 'scopes', scope, 'editor-lease.json')), false);
});

test('lease persists through actual Store restart, renews explicitly and hands off only after expiry', async t => {
  const f = await fixture(t); const owner = randomUUID(), successor = randomUUID(); const now = 1800000000000;
  const acquired = f.store.acquireEditingLease(scope, owner, 'ninetails', 90, now);
  assert.deepEqual(acquired, { experience: 'ninetails', expiresAt: now + 90000 });
  const persisted = JSON.parse(fs.readFileSync(path.join(f.root, 'scopes', scope, 'editor-lease.json'), 'utf8'));
  assert.equal(persisted.owner, owner); assert.equal(persisted.expiresAt, now + 90000);
  const restarted = new Store(f.root);
  assert.throws(() => restarted.assertEditingLease(scope, undefined, now + 10000), { status: 409 });
  assert.throws(() => restarted.acquireEditingLease(scope, successor, 'eevee', 90, now + 89999), { status: 409 });
  const renewed = restarted.acquireEditingLease(scope, owner, 'ninetails', 90, now + 10000);
  assert.equal(renewed.expiresAt, now + 100000);
  assert.throws(() => restarted.acquireEditingLease(scope, successor, 'eevee', 90, now + 99999), { status: 409 });
  const afterExpiry = new Store(f.root);
  afterExpiry.assertEditingLease(scope, successor, now + 100000);
  const handoff = JSON.parse(fs.readFileSync(path.join(f.root, 'scopes', scope, 'editor-lease.json'), 'utf8'));
  assert.equal(handoff.owner, successor); assert.equal(handoff.experience, 'eevee'); assert.equal(handoff.expiresAt, now + 190000);
  assert.throws(() => afterExpiry.assertEditingLease(scope, owner, now + 100001), { status: 409 });
});

test('TTL boundaries and persisted release allow immediate authorized handoff without deleting source', async t => {
  const f = await fixture(t); const owner = randomUUID(), next = randomUUID(); const now = 1800000000000;
  assert.equal(f.store.acquireEditingLease(scope, owner, 'eevee', 15, now).expiresAt, now + 15000);
  assert.equal(f.store.acquireEditingLease(scope, owner, 'eevee', 120, now).expiresAt, now + 120000);
  assert.throws(() => f.store.releaseEditingLease(scope, next, now + 1), { status: 409 });
  assert.deepEqual(f.store.releaseEditingLease(scope, owner, now + 1), { released: true });
  const reopened = new Store(f.root);
  assert.equal(reopened.acquireEditingLease(scope, next, 'ninetails', 90, now + 2).expiresAt, now + 90002);
  assert.equal(reopened.workspace(scope).revision, 0);
  assert.throws(() => reopened.acquireEditingLease('../escape', owner, 'eevee', 90, now), { status: 400 });
});

test('CAS conflict with a valid lease preserves both committed source and the editor lease', async t => {
  const f = await fixture(t); const owner = randomUUID(); const first = Buffer.from('const original = 1;'), second = Buffer.from('const unsaved = 2;');
  const firstDigest = hash(first), secondDigest = hash(second);
  f.store.putBlob(scope, firstDigest, first); f.store.putBlob(scope, secondDigest, second);
  const original = { 'index.ts': { digest: firstDigest, size: first.length } }; const pending = { 'index.ts': { digest: secondDigest, size: second.length } };
  f.store.saveWorkspace(scope, 0, original);
  assert.equal((await f.lease({ owner, experience: 'ninetails', ttlSeconds: 90 })).status, 200);
  assert.equal((await f.save(0, pending, owner)).status, 409);
  assert.deepEqual(f.store.workspace(scope).files, original); assert.equal(f.store.workspace(scope).revision, 1);
  assert.deepEqual(f.store.getBlob(scope, firstDigest), first); assert.deepEqual(f.store.getBlob(scope, secondDigest), second);
  assert.doesNotThrow(() => f.store.assertEditingLease(scope, owner));
  assert.throws(() => f.store.assertEditingLease(scope, randomUUID()), { status: 409 });
  assert.equal((await f.save(1, pending, owner)).status, 200);
  assert.equal(f.store.workspace(scope).revision, 2); assert.deepEqual(f.store.workspace(scope).files, pending);
});

test('corrupt durable lease fails closed instead of silently allowing a second writer', async t => {
  const f = await fixture(t); const owner = randomUUID();
  f.store.acquireEditingLease(scope, owner, 'ninetails', 90);
  const file = path.join(f.root, 'scopes', scope, 'editor-lease.json'); fs.writeFileSync(file, '{corrupt');
  const restarted = new Store(f.root);
  assert.throws(() => restarted.assertEditingLease(scope, owner), { status: 503 });
  assert.throws(() => restarted.acquireEditingLease(scope, randomUUID(), 'eevee', 90), { status: 503 });
  assert.equal((await f.save(0, {}, owner)).status, 503);
  assert.equal(restarted.workspace(scope).revision, 0);
});
