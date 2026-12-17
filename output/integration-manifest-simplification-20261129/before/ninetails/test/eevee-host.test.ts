import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EeveeHost } from '../src/server/eevee-host.ts';
import { WorkspaceError } from '../src/server/types.ts';
import type { ActivitySummaryV1 } from '@cocsi-mg/eevee-learning-module-contracts';

const auth = 'synthetic-eevee-session-token';
const base = 'https://eevee.example.test/api/v1';
const assignment = { id: 11, classId: 101, title: 'Synthetic assignment', description: 'Public description', workerType: 'node_default', runtime: 'node', maxAttempts: 3 };
const actor = { application: 'eevee', realm: 'eevee-platform', userId: 1, role: 'aluno' };
const catalogRoute = 'platform/activities/catalog?experience=ninetails';
const contextRoute = 'platform/activities/assignments/11/context?experience=ninetails';
const manageRoute = `${contextRoute}&manage=true`;
const attemptsRoute = 'platform/activities/assignments/11/attempts?experience=ninetails';
function activity(patch: Partial<ActivitySummaryV1> = {}): ActivitySummaryV1 {
  return { schemaVersion: 1, reference: { providerId: 'assignments', activityId: '11' }, classId: '101',
    title: assignment.title, description: assignment.description,
    capabilities: ['eevee.assignment/v1', 'programming.source/v1', 'worker.node-default/v1', 'runtime.node/v1'],
    permittedExperiences: ['eevee', 'ninetails'], availability: { state: 'available', startAt: null, dueAt: null },
    assessment: { mode: 'graded', maxAttempts: 3 }, progress: { state: 'not-started', score: null }, actions: [], ...patch };
}
function activityContext(summary = activity(), data: Record<string, unknown> = { ...assignment }) {
  return { activity: summary, content: { schema: 'programming.source/v1', data } };
}
const rejected = (status: number) => (error: unknown) => error instanceof WorkspaceError && error.status === status;
function fixture(options: { localAllowed?: boolean; storageUrl?: string; apiUrl?: string } = {}) {
  const apiUrl = options.apiUrl ?? base;
  const responses = new Map<string, unknown>([
    ['auth/me', { userId: 1, role: 'aluno' }],
    [catalogRoute, [activity()]],
    [contextRoute, activityContext()],
    ['assignment-storage/11/workspace/grant', { scope: 'eevee-u1-a11', url: '/storage', token: 'synthetic-scoped-storage-token' }],
    [attemptsRoute, [{ id: 7, status: 'completed', score: 1, isAcceptable: true, report: 'Synthetic feedback', sourceSnapshotId: 'a'.repeat(64) }]],
  ]);
  const calls: { resource: string; url: string; init?: RequestInit }[] = [];
  const host = new EeveeHost({ ...options, apiUrl, fetcher: (async (value: string | URL | Request, init?: RequestInit) => {
    const url = String(value); assert.ok(url.startsWith(`${apiUrl}/`)); const resource = url.slice(apiUrl.length + 1);
    calls.push({ resource, url, init });
    assert.ok(responses.has(resource), `Unexpected EEVEE request: ${resource}`);
    return new Response(JSON.stringify(responses.get(resource)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch });
  return { host, responses, calls };
}

test('EEVEE catalog uses the common activity contract and maps one assignment identity to supported runtimes', async () => {
  const f = fixture();
  f.responses.set(catalogRoute, [{ ...activity(), answerKey: 'private-key', attempts: [{ userId: 99 }], detectionEvidence: 'staff-private' },
    activity({ reference: { providerId: 'assignments', activityId: '12' }, capabilities: ['eevee.assignment/v1', 'programming.source/v1', 'worker.python-default/v1', 'runtime.python/v1'] }),
    activity({ reference: { providerId: 'assignments', activityId: '13' }, capabilities: ['eevee.assignment/v1', 'programming.source/v1', 'worker.node-reactjs-cypress/v1', 'runtime.react/v1'] }),
    activity({ reference: { providerId: 'assignments', activityId: '14' }, capabilities: ['eevee.assignment/v1', 'programming.source/v1', 'worker.unknown-worker/v1'] })]);
  const catalog = await f.host.catalog(auth);
  assert.deepEqual(f.calls.map(call => call.resource), ['auth/me', catalogRoute]);
  assert.deepEqual(catalog.user, { userId: 1, role: 'aluno' });
  assert.deepEqual(catalog.assignments.map(value => value.runtime), ['node', 'python', 'react', null]);
  assert.deepEqual(Object.keys(catalog.assignments[0]).sort(), ['classId', 'description', 'dueDate', 'id', 'maxAttempts', 'runtime', 'title', 'workerType']);
  assert.equal(JSON.stringify(catalog).includes('private'), false);
  for (const call of f.calls) {
    assert.deepEqual(call.init!.headers, { Cookie: `eevee_auth=${auth}`, 'Content-Type': 'application/json' });
    assert.equal(call.init!.redirect, 'error'); assert.equal(call.init!.cache, 'no-store');
  }
});

test('EEVEE context bridge requests explicit management authority and derives runtime from trusted worker type', async () => {
  const f = fixture();
  f.responses.set('auth/me', { userId: 9, role: 'professor' });
  f.responses.set(manageRoute, activityContext(activity({ capabilities: ['eevee.assignment/v1', 'programming.source/v1', 'worker.node-reactjs-cypress/v1', 'runtime.react/v1'] }), { ...assignment, workerType: 'node_reactjs_cypress', runtime: 'python', detectionEvidence: 'staff-private' }));
  const context = await f.host.context(auth, 11, true);
  assert.deepEqual(f.calls.map(call => call.resource), ['auth/me', manageRoute]);
  assert.equal(context.actor.userId, 9); assert.equal(context.assignment.runtime, 'react');
  assert.equal(JSON.stringify(context).includes('staff-private'), false);
  f.responses.set('auth/me', { userId: 1, role: 'aluno' });
  f.responses.set(manageRoute, { ...activityContext(), actor: { ...actor, role: 'admin' } });
  await assert.rejects(() => f.host.context(auth, 11, true), rejected(404));
});

test('common context rejects foreign provider, activity, class, content schema and unpermitted experience', async () => {
  const f = fixture();
  for (const value of [
    activityContext(activity({ reference: { providerId: 'another-provider', activityId: '11' } })),
    activityContext(activity({ reference: { providerId: 'assignments', activityId: '12' } })),
    activityContext(activity({ classId: '202' })),
    { activity: activity(), content: { schema: 'native.practice/v1', data: assignment } },
    activityContext(activity(), { ...assignment, id: 12 }),
    activityContext(activity({ permittedExperiences: ['eevee'] })),
  ]) {
    f.responses.set(contextRoute, value);
    await assert.rejects(() => f.host.context(auth, 11), rejected(502));
  }
});

test('common catalog rejects provider substitution and teacher policy that excludes Ninetails', async () => {
  for (const summary of [activity({ reference: { providerId: 'native-learning', activityId: '11' } }), activity({ permittedExperiences: ['eevee'] })]) {
    const f = fixture(); f.responses.set(catalogRoute, [summary]);
    await assert.rejects(() => f.host.catalog(auth), rejected(502));
  }
});

test('context actor comes only from a fresh authenticated principal, not provider-supplied role data', async () => {
  const f = fixture(); f.responses.set(contextRoute, { ...activityContext(), actor: { ...actor, role: 'admin', userId: 99 } });
  assert.deepEqual((await f.host.context(auth, 11)).actor, actor);
  assert.deepEqual(f.calls.map(call => call.resource), ['auth/me', contextRoute]);
  f.responses.set('auth/me', { userId: 1, role: 'guest' });
  await assert.rejects(() => f.host.context(auth, 11), rejected(401));
  assert.equal(f.calls.filter(call => call.resource === contextRoute).length, 1);
});

test('own attempt history and submission result bridge use the authenticated host route without a caller user ID', async () => {
  const f = fixture(); const expected = f.responses.get(attemptsRoute);
  assert.deepEqual(await f.host.attempts(auth, 11), expected);
  assert.deepEqual(await f.host.result(auth, 11, 7, 'submission'), expected);
  assert.deepEqual(f.calls.map(call => call.resource), [attemptsRoute, 'auth/me', contextRoute, attemptsRoute]);
  assert.ok(f.calls.every(call => !call.url.includes('userId=') && call.init?.body === undefined));
});

test('preview result is checked against the authorized assignment before returning it', async () => {
  const f = fixture(); f.responses.set('scheduling/preview/7', { id: 7, assignmentId: 11, status: 'completed' });
  assert.deepEqual(await f.host.result(auth, 11, 7, 'preview'), { id: 7, assignmentId: 11, status: 'completed' });
  f.responses.set('scheduling/preview/7', { id: 7, assignmentId: 12, status: 'completed' });
  await assert.rejects(() => f.host.result(auth, 11, 7, 'preview'), rejected(404));
});

test('scheduler requests carry only the authorized assignment and immutable snapshot identifier', async () => {
  const f = fixture(); const snapshotId = 'a'.repeat(64);
  f.responses.set('scheduling/await', { id: 7 }); f.responses.set('scheduling/preview', { id: 8 });
  await f.host.schedule(auth, 11, snapshotId, 'submission'); await f.host.schedule(auth, 11, snapshotId, 'preview');
  assert.deepEqual(f.calls.map(call => call.resource), ['scheduling/await', 'scheduling/preview']);
  for (const call of f.calls) {
    assert.equal(call.init!.method, 'POST');
    assert.deepEqual(JSON.parse(call.init!.body as string), { assignmentId: 11, sourceSnapshotId: snapshotId, ...(call.resource === 'scheduling/preview' ? { requireFreshPreview: true } : {}) });
  }
  await assert.rejects(async () => f.host.schedule(auth, 11, 'not-a-snapshot', 'submission'), rejected(400));
  assert.equal(f.calls.length, 2);
});

test('storage grants must match the reloaded owner and exact assignment scope', async () => {
  const f = fixture();
  for (const scope of ['eevee-u2-a11', 'eevee-u1-a12', 'espeon-u1-a11']) {
    f.responses.set('assignment-storage/11/workspace/grant', { scope, url: '/storage', token: 'synthetic-token' });
    await assert.rejects(() => f.host.grant(auth, 11), rejected(502));
  }
  assert.deepEqual(f.calls.map(call => call.resource), Array(3).fill(['auth/me', 'assignment-storage/11/workspace/grant']).flat());
});

test('relative HTTPS storage grants resolve through the configured primary host and fixed storage override', async () => {
  const f = fixture(); const grant = await f.host.grant(auth, 11);
  assert.equal(grant.url, 'https://eevee.example.test/storage'); assert.equal(grant.scope, 'eevee-u1-a11');
  const overridden = fixture({ storageUrl: 'https://storage.example.test/private' });
  assert.equal((await overridden.host.grant(auth, 11)).url, 'https://storage.example.test/private');
});

test('unsafe storage-grant URLs reject non-HTTPS, credential, query and fragment endpoints', async () => {
  const f = fixture();
  for (const url of ['http://storage.example.test', 'http://127.0.0.1:3020', 'file:///etc/passwd', 'data:application/json,{}', 'https://user:secret@storage.example.test', 'https://storage.example.test?token=private', 'https://storage.example.test/#private']) {
    f.responses.set('assignment-storage/11/workspace/grant', { scope: 'eevee-u1-a11', url, token: 'synthetic-token' });
    await assert.rejects(() => f.host.grant(auth, 11), error => error instanceof WorkspaceError && [502, 503].includes(error.status), url);
  }
  assert.equal(f.calls.length, 14);
});

test('local storage transport requires explicit opt-in and allows plaintext loopback only', async () => {
  const f = fixture({ apiUrl: 'http://127.0.0.1:3000/api/v1', localAllowed: true });
  f.responses.set('assignment-storage/11/workspace/grant', { scope: 'eevee-u1-a11', url: 'http://127.0.0.1:3020', token: 'synthetic-token' });
  assert.equal((await f.host.grant(auth, 11)).url, 'http://127.0.0.1:3020');
  f.responses.set('assignment-storage/11/workspace/grant', { scope: 'eevee-u1-a11', url: 'http://192.0.2.10:3020', token: 'synthetic-token' });
  await assert.rejects(() => f.host.grant(auth, 11), rejected(503));
  assert.throws(() => fixture({ apiUrl: 'http://127.0.0.1:3000/api/v1' }), rejected(503));
  assert.throws(() => fixture({ apiUrl: 'https://user:password@eevee.example.test/api/v1' }), rejected(503));
});

test('opaque browser authentication cannot inject cookies into host requests', async () => {
  const f = fixture();
  for (const value of ['', 'token; role=admin', 'token\r\nX-Role: admin']) await assert.rejects(() => f.host.authenticate(value), rejected(401));
  assert.equal(f.calls.length, 0);
});
