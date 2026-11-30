const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  ActivityRegistry,
  activityIdentifier,
  activityReference,
  safeActivityHref,
  projectActivityOutcome,
} = require('../dist');

const scope = {
  actor: { userId: 23, email: 'student@example.test', role: 'aluno' },
  classId: '101',
  manage: false,
};
const summary = (patch = {}) => ({
  schemaVersion: 1,
  reference: { providerId: 'assignments', activityId: '11' },
  classId: '101',
  title: 'Synthetic task',
  description: 'Public prompt',
  capabilities: ['programming.source/v1', 'runtime.node/v1'],
  permittedExperiences: ['eevee', 'ninetails'],
  availability: { state: 'available', startAt: null, dueAt: null },
  assessment: { mode: 'graded', maxAttempts: 3 },
  progress: { state: 'not-started', score: null },
  actions: [],
  ...patch,
});
const context = (activity) => ({
  activity,
  content: {
    schema: activity.capabilities[0],
    data: { prompt: 'Synthetic task' },
  },
});
const reviewedProjectors = new Map([
  ['programming.source/v1', (value) => ({ prompt: value.prompt })],
  ['chemistry.molecule/v1', (value) => ({ prompt: value.prompt })],
]);
function fixture(activity = summary()) {
  const registry = new ActivityRegistry(reviewedProjectors);
  const calls = [];
  registry.registerProvider({
    id: activity.reference.providerId,
    list: async (value) => {
      calls.push(value);
      return [activity];
    },
    context: async (value, id) => {
      calls.push({ scope: value, id });
      return context(activity);
    },
  });
  registry.registerExperience({
    id: 'eevee',
    label: 'EEVEE',
    routePrefix: '/',
    supports: (a) => a.capabilities.includes('programming.source/v1'),
    launch: (c) => `/assignment/${c.activity.reference.activityId}/workspace`,
  });
  registry.registerExperience({
    id: 'ninetails',
    label: 'Ninetails',
    routePrefix: '/ninetails/',
    supports: (a) => a.capabilities.includes('runtime.node/v1'),
    launch: (c) => `/ninetails/assignment/${c.activity.reference.activityId}`,
  });
  return { registry, calls };
}

test('one registered assignment keeps one identity across explicitly permitted compatible experiences', async () => {
  const { registry, calls } = fixture();
  const rows = await registry.catalog(scope);
  assert.equal(rows.length, 1);
  const value = await registry.context(scope, rows[0].reference);
  const identity = structuredClone(value.activity.reference);
  assert.equal(registry.launch('eevee', value), '/assignment/11/workspace');
  assert.equal(registry.launch('ninetails', value), '/ninetails/assignment/11');
  assert.deepEqual(value.activity.reference, identity);
  assert.equal(calls[0], scope);
  assert.equal(calls[1].scope, scope);
  assert.deepEqual(
    registry
      .actions(rows[0], '/api/v1/platform/activities/assignments/11/launch')
      .map((a) => a.id),
    ['eevee', 'ninetails'],
  );
});

test('arbitrary reviewed provider, capability and experience register without a native provider branch', async () => {
  const registry = new ActivityRegistry(reviewedProjectors);
  const task = summary({
    reference: { providerId: 'chemistry-lab', activityId: 'molecule-7' },
    capabilities: ['chemistry.molecule/v1'],
    permittedExperiences: ['molecule-viewer'],
  });
  registry.registerProvider({
    id: 'chemistry-lab',
    list: async () => [task],
    context: async () => context(task),
  });
  registry.registerExperience({
    id: 'molecule-viewer',
    label: 'Molecule viewer',
    routePrefix: '/modules/chemistry-lab/',
    supports: (a) => a.capabilities.includes('chemistry.molecule/v1'),
    launch: (c) =>
      `/modules/chemistry-lab/activity/${c.activity.reference.activityId}`,
  });
  const rows = await registry.catalog(scope);
  assert.deepEqual(registry.providerIds(), ['chemistry-lab']);
  assert.deepEqual(rows[0].reference, task.reference);
  assert.equal(
    registry.launch(
      'molecule-viewer',
      await registry.context(scope, task.reference),
    ),
    '/modules/chemistry-lab/activity/molecule-7',
  );
});

test('experience permission and compatibility are independent requirements', () => {
  const f = fixture();
  const denied = summary({ permittedExperiences: ['eevee'] });
  assert.throws(
    () => f.registry.launch('ninetails', context(denied)),
    /unavailable/,
  );
  const incompatible = summary({
    capabilities: ['programming.source/v1', 'runtime.java/v1'],
  });
  assert.throws(
    () => f.registry.launch('ninetails', context(incompatible)),
    /unavailable/,
  );
  assert.deepEqual(
    f.registry.actions(incompatible, '/launch').map((a) => a.id),
    ['eevee'],
  );
});

test('closed, upcoming, suspended, draft and unavailable activities have disabled actions and cannot launch', () => {
  const { registry } = fixture();
  for (const state of [
    'closed',
    'upcoming',
    'suspended',
    'draft',
    'unavailable',
  ]) {
    const task = summary({
      availability: { state, startAt: null, dueAt: null },
    });
    assert.ok(registry.actions(task, '/launch').every((a) => a.disabled));
    assert.throws(
      () => registry.launch('ninetails', context(task)),
      /unavailable/,
    );
  }
});

test('catalog rejects provider substitution, cross-class records and excessive provider output', async () => {
  for (const task of [
    summary({ classId: '202' }),
    summary({ reference: { providerId: 'learning', activityId: '11' } }),
  ]) {
    const registry = new ActivityRegistry(reviewedProjectors);
    registry.registerProvider({
      id: 'assignments',
      list: async () => [task],
      context: async () => context(task),
    });
    await assert.rejects(() => registry.catalog(scope), /scope mismatch/);
  }
  const registry = new ActivityRegistry(reviewedProjectors);
  registry.registerProvider({
    id: 'assignments',
    list: async () => Array(1001).fill(summary()),
    context: async () => context(summary()),
  });
  await assert.rejects(() => registry.catalog(scope), /limit/);
});

test('context rejects a returned foreign task, provider or class even when the provider port succeeds', async () => {
  for (const task of [
    summary({ classId: '202' }),
    summary({ reference: { providerId: 'assignments', activityId: '12' } }),
    summary({ reference: { providerId: 'learning', activityId: '11' } }),
  ]) {
    const registry = new ActivityRegistry(reviewedProjectors);
    registry.registerProvider({
      id: 'assignments',
      list: async () => [],
      context: async () => context(task),
    });
    await assert.rejects(
      () =>
        registry.context(scope, {
          providerId: 'assignments',
          activityId: '11',
        }),
      /scope mismatch/,
    );
  }
});

test('registry rejects duplicate, unknown or malformed identifiers and references', () => {
  const { registry } = fixture();
  assert.throws(
    () => registry.registerProvider({ id: 'assignments' }),
    /Duplicate/,
  );
  assert.throws(
    () => registry.registerExperience({ id: 'eevee' }),
    /Duplicate/,
  );
  for (const id of [
    '',
    '../provider',
    'MixedCase',
    'a/b',
    'a'.repeat(64),
    null,
  ])
    assert.throws(() => activityIdentifier(id));
  for (const id of [
    '',
    '../task',
    'a..b',
    'a/b',
    'a\\b',
    'a?x=1',
    'x'.repeat(129),
    null,
  ])
    assert.throws(() =>
      activityReference({ providerId: 'assignments', activityId: id }),
    );
  assert.throws(() => registry.provider('unknown'), /Unknown/);
  assert.throws(() => registry.experience('unknown'), /Unknown/);
});

test('launch routes stay inside the reviewed experience and reject external or encoded traversal routes', () => {
  for (const value of [
    'https://attacker.test/',
    '//attacker.test/',
    '/modules/chemistry-lab/\\evil',
    '/modules/chemistry-lab/%2e%2e/foreign',
    '/modules/chemistry-lab/%2fescape',
    '/modules/other/task',
    '/modules/chemistry-lab/../../foreign',
    '/modules/chemistry-lab/\nmalformed',
  ])
    assert.throws(() => safeActivityHref(value, '/modules/chemistry-lab/'));
  assert.equal(
    safeActivityHref(
      '/modules/chemistry-lab/task-1',
      '/modules/chemistry-lab/',
    ),
    '/modules/chemistry-lab/task-1',
  );
});

test('outcome operation IDs require a real UUID and bounded finite scores', () => {
  const value = {
    schemaVersion: 1,
    reference: { providerId: 'chemistry-lab', activityId: 'molecule-7' },
    operationId: '550e8400-e29b-41d4-a716-446655440000',
    state: 'completed',
    score: null,
  };
  assert.deepEqual(projectActivityOutcome(value), value);
  for (const operationId of [
    '-'.repeat(36),
    '550e8400-e29b-41d4-a716-44665544000_',
    'not-a-uuid',
    null,
  ])
    assert.throws(() => projectActivityOutcome({ ...value, operationId }));
  for (const score of [-1, 1.01, Infinity, NaN, '1'])
    assert.throws(() => projectActivityOutcome({ ...value, score }));
});
