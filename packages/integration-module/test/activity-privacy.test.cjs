const { test } = require('node:test');
const assert = require('node:assert/strict');
const sdk = require('../dist');
const {
  ActivityRegistry,
  createPublicContentProjector,
  projectActivitySummary,
  projectActivityContext,
  projectActivityOutcome,
  createIntegrationModuleClient,
} = sdk;

const marker = 'staff-private-activity-sentinel';
const privateFields = {
  evidence: [{ findings: [marker] }],
  integrity: { providerClaims: [marker] },
  reviewerNotes: marker,
  sourceAddress: '203.0.113.7',
  signature: marker,
  token: marker,
  answerKey: marker,
};
const scope = {
  actor: { userId: 23, email: 'student@example.test', role: 'aluno' },
  classId: '101',
  manage: false,
};
const summary = (patch = {}) => ({
  schemaVersion: 1,
  reference: { providerId: 'synthetic-provider', activityId: 'task-7' },
  classId: '101',
  title: 'Public task',
  description: 'Public instructions',
  capabilities: ['synthetic.lesson/v1'],
  permittedExperiences: ['eevee', 'synthetic-reader'],
  availability: { state: 'available', startAt: null, dueAt: null },
  assessment: { mode: 'graded', maxAttempts: 3 },
  progress: { state: 'completed', score: 0.75 },
  actions: [],
  ...patch,
});
const projector = createPublicContentProjector({
  type: 'object',
  required: ['prompt', 'sections'],
  properties: {
    prompt: { type: 'string', maxLength: 1000 },
    sections: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string', maxLength: 100 },
          choices: {
            type: 'array',
            maxItems: 4,
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', maxLength: 50 },
                label: { type: 'string', maxLength: 100 },
              },
            },
          },
        },
      },
    },
  },
});
const projectors = new Map([['synthetic.lesson/v1', projector]]);
const data = () => ({
  prompt: 'Public prompt',
  sections: [
    {
      heading: 'Public heading',
      choices: [{ id: 'a', label: 'Public option' }],
    },
  ],
});
const pollutedSummary = () => ({
  ...summary(),
  ...privateFields,
  reference: { ...summary().reference, ...privateFields },
  availability: { ...summary().availability, ...privateFields },
  assessment: { ...summary().assessment, ...privateFields },
  progress: { ...summary().progress, ...privateFields },
  actions: [
    {
      id: 'synthetic-reader',
      label: 'Open',
      href: '/modules/synthetic-reader/task-7',
      disabled: false,
      ...privateFields,
    },
  ],
});
const pollutedContext = () => ({
  ...privateFields,
  activity: pollutedSummary(),
  content: {
    schema: 'synthetic.lesson/v1',
    ...privateFields,
    data: {
      ...data(),
      ...privateFields,
      sections: [
        {
          ...data().sections[0],
          ...privateFields,
          choices: [{ ...data().sections[0].choices[0], ...privateFields }],
        },
      ],
    },
  },
});

test('public activity summary strips unknown nested fields while preserving authorized academic score and experience policy', () => {
  const clean = projectActivitySummary(pollutedSummary());
  assert.deepEqual(
    clean,
    summary({
      actions: [
        {
          id: 'synthetic-reader',
          label: 'Open',
          href: '/modules/synthetic-reader/task-7',
          disabled: false,
        },
      ],
    }),
  );
  assert.equal(JSON.stringify(clean).includes(marker), false);
  assert.equal(clean.progress.score, 0.75);
  assert.notEqual(clean.reference, pollutedSummary().reference);
});

test('reviewed public content projectors strip private fields at every object and array nesting level', () => {
  const result = projectActivityContext(pollutedContext(), projectors);
  assert.deepEqual(result.content, {
    schema: 'synthetic.lesson/v1',
    data: data(),
  });
  assert.equal(JSON.stringify(result).includes(marker), false);
  assert.deepEqual(Object.keys(result).sort(), ['activity', 'content']);
  assert.deepEqual(Object.keys(result.content).sort(), ['data', 'schema']);
});

test('unsupported versions, schemas and malformed registered public fields fail closed', () => {
  for (const schemaVersion of [0, 2, '1', null])
    assert.throws(() =>
      projectActivitySummary({ ...summary(), schemaVersion }),
    );
  assert.throws(
    () =>
      projectActivityContext(
        {
          ...pollutedContext(),
          content: { schema: 'unreviewed.content/v9', data: privateFields },
        },
        projectors,
      ),
    /Unsupported/,
  );
  assert.throws(() =>
    projectActivityContext(
      {
        ...pollutedContext(),
        content: {
          schema: 'synthetic.lesson/v1',
          data: { prompt: { value: marker }, sections: [] },
        },
      },
      projectors,
    ),
  );
  assert.throws(
    () =>
      projector({ prompt: 'ok', sections: Array(4).fill(data().sections[0]) }),
    /array/,
  );
  for (const key of [
    'evidence',
    'findings',
    'providerClaims',
    'sourceAddress',
    'reviewerId',
    'controlToken',
    'answerKey',
    'correctChoiceId',
  ]) {
    assert.throws(
      () =>
        createPublicContentProjector({
          type: 'object',
          properties: { [key]: { type: 'string' } },
        }),
      /Private field/,
    );
  }
});

test('generic outcomes have no staff review, provider verification, private feedback or credentials', () => {
  const expected = {
    schemaVersion: 1,
    reference: summary().reference,
    operationId: '550e8400-e29b-41d4-a716-446655440000',
    state: 'completed',
    score: 0.75,
  };
  const result = projectActivityOutcome({
    ...expected,
    ...privateFields,
    reference: { ...expected.reference, ...privateFields },
    feedback: { staffNotes: marker },
    detectionScore: 0.99,
  });
  assert.deepEqual(result, expected);
  assert.equal(JSON.stringify(result).includes(marker), false);
});

test('registry catalog/context preserve one provider identity across permitted experiences without exposing provider internals', async () => {
  const registry = new ActivityRegistry(projectors);
  registry.registerProvider({
    id: 'synthetic-provider',
    list: async () => [pollutedSummary()],
    context: async () => pollutedContext(),
  });
  for (const [id, prefix] of [
    ['eevee', '/activities'],
    ['synthetic-reader', '/modules/synthetic-reader'],
  ]) {
    registry.registerExperience({
      id,
      label: id,
      routePrefix: prefix,
      supports: () => true,
      launch: (context) => `${prefix}/${context.activity.reference.activityId}`,
    });
  }
  const catalog = await registry.catalog(scope);
  assert.equal(catalog.length, 1);
  const context = await registry.context(scope, catalog[0].reference);
  assert.equal(JSON.stringify(context).includes(marker), false);
  const original = structuredClone(context.activity.reference);
  assert.equal(registry.launch('eevee', context), '/activities/task-7');
  assert.equal(
    registry.launch('synthetic-reader', context),
    '/modules/synthetic-reader/task-7',
  );
  assert.deepEqual(context.activity.reference, original);
});

test('registry rejects foreign provider/activity/class context and unreviewed provider content', async () => {
  for (const activity of [
    summary({
      reference: { providerId: 'foreign-provider', activityId: 'task-7' },
    }),
    summary({
      reference: { providerId: 'synthetic-provider', activityId: 'task-8' },
    }),
    summary({ classId: '202' }),
  ]) {
    const registry = new ActivityRegistry(projectors);
    registry.registerProvider({
      id: 'synthetic-provider',
      list: async () => [],
      context: async () => ({
        activity,
        content: { schema: 'synthetic.lesson/v1', data: data() },
      }),
    });
    await assert.rejects(
      () => registry.context(scope, summary().reference),
      /scope mismatch/,
    );
  }
  const registry = new ActivityRegistry(projectors);
  registry.registerProvider({
    id: 'synthetic-provider',
    list: async () => [],
    context: async () => ({
      activity: summary(),
      content: { schema: 'unknown.schema/v1', data: privateFields },
    }),
  });
  await assert.rejects(
    () => registry.context(scope, summary().reference),
    /Unsupported/,
  );
});

test('malicious action hrefs and experience route escapes never enter a public activity or launch response', () => {
  for (const href of [
    'https://attacker.test',
    '//attacker.test',
    '/modules/%2e%2e/foreign',
    '/modules/\\escape',
    '/modules/\nprivate',
  ]) {
    assert.throws(() =>
      projectActivitySummary(
        summary({
          actions: [
            { id: 'synthetic-reader', label: 'Open', href, disabled: false },
          ],
        }),
      ),
    );
  }
  const registry = new ActivityRegistry(projectors);
  registry.registerExperience({
    id: 'synthetic-reader',
    label: 'Open',
    routePrefix: '/modules/synthetic-reader',
    supports: () => true,
    launch: () => '/modules/synthetic-reader/../../foreign',
  });
  assert.throws(
    () =>
      registry.launch('synthetic-reader', {
        activity: summary(),
        content: { schema: 'synthetic.lesson/v1', data: data() },
      }),
    /outside registered/,
  );
});

test('module host client verifies returned scope and projects public context without trusting raw response fields', async () => {
  let responseBody = pollutedContext();
  const calls = [];
  const client = createIntegrationModuleClient({
    endpoint: 'https://eevee.example.test/platform/activity-modules',
    moduleId: 'synthetic-provider',
    credential: 'synthetic-workload-credential-with-32-bytes',
    contentProjectors: projectors,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(responseBody));
    },
  });
  const reference = { ...summary().reference, classId: '101' };
  assert.equal(
    JSON.stringify(
      await client.context(reference, 'synthetic-user-assertion'),
    ).includes(marker),
    false,
  );
  for (const patch of [
    { reference: { providerId: 'foreign-provider', activityId: 'task-7' } },
    { reference: { providerId: 'synthetic-provider', activityId: 'task-8' } },
    { classId: '202' },
  ]) {
    responseBody = {
      ...pollutedContext(),
      activity: { ...pollutedSummary(), ...patch },
    };
    await assert.rejects(
      () => client.context(reference, 'synthetic-user-assertion'),
      /scope mismatch/,
    );
  }
  assert.ok(
    calls.every(
      (call) =>
        call.init.redirect === 'error' &&
        call.init.headers['Cache-Control'] === 'no-store',
    ),
  );
  assert.ok(
    calls.every(
      (call) =>
        !JSON.parse(call.init.body).actor && !JSON.parse(call.init.body).score,
    ),
  );
});

test('public activity SDK exports no detector, ingress observer, evidence store or telemetry policy', () => {
  for (const name of [
    'ProviderIdentityVerifier',
    'inspectIngress',
    'telemetryFindings',
    'WorkspaceStore',
    'recordSessionIngress',
  ])
    assert.equal(Object.hasOwn(sdk, name), false);
});
