const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const {
  PROTOCOL,
  canonical,
  artifactScope,
  jobName,
  sign,
  verify,
  keyFor,
  createMemoryState,
  createGateway,
  createDispatcher,
  createClient,
} = require('../dist/index.js');
const eeveeKey = 'synthetic-eevee-runtime-key-32-characters';
const espeonKey = 'synthetic-espeon-runtime-key-32-characters';
const profiles = {
  eevee: {
    realm: 'eevee',
    key: eeveeKey,
    modules: ['assignments'],
    operations: ['execute', 'read', 'cancel'],
    workerTypes: ['node_default'],
  },
  espeon: {
    realm: 'espeon',
    key: espeonKey,
    modules: ['sql-lab'],
    operations: ['execute', 'read', 'cancel'],
    workerTypes: ['node_default_postgresql'],
  },
};
const principal = (app) => ({
  application: app,
  realm: app,
  subject: '42',
  roles: [],
  permissions: [],
});
function command(app = 'espeon', patch = {}) {
  const n = Date.now();
  return {
    protocol: PROTOCOL,
    application: app,
    realm: app,
    subject: '42',
    module: app === 'eevee' ? 'assignments' : 'sql-lab',
    resource: 'same-resource',
    executionId: randomUUID(),
    requestId: randomUUID(),
    operation: 'execute',
    issuedAt: n,
    expiresAt: n + 60000,
    workerType: app === 'eevee' ? 'node_default' : 'node_default_postgresql',
    workerData: { files: { 'main.js': '// synthetic fixture' } },
    artifacts: [],
    ...patch,
  };
}
const signed = (c) => sign(c, profiles[c.application].key);
function fixture() {
  const state = createMemoryState(),
    messages = [],
    cancels = [];
  const queue = {
    async add(e, n) {
      messages.push({ e, n });
    },
    async cancel(n) {
      cancels.push(n);
    },
  };
  return {
    state,
    messages,
    cancels,
    queue,
    gateway: createGateway({ applications: profiles, state, queue }),
  };
}
for (const [name, mutate] of [
  ['invalid signature', (e) => ({ ...e, signature: '00'.repeat(32) })],
  [
    'forged application id',
    (e) => ({
      ...e,
      command: {
        ...e.command,
        application: 'eevee',
        realm: 'eevee',
        module: 'assignments',
        workerType: 'node_default',
      },
    }),
  ],
  [
    'tampered actor',
    (e) => ({ ...e, command: { ...e.command, subject: 'other' } }),
  ],
  [
    'unknown protocol major',
    (e) => ({
      ...e,
      command: { ...e.command, protocol: 'eevee.platform.execution.v2' },
    }),
  ],
])
  test(name + ' never reaches the queue', async () => {
    const f = fixture();
    await assert.rejects(f.gateway.handle(mutate(signed(command()))));
    assert.equal(f.messages.length, 0);
  });
test('worker capability, module, realm and expired requests fail closed', async () => {
  for (const patch of [
    { workerType: 'python_default' },
    { module: 'foreign' },
    { realm: 'foreign' },
    { issuedAt: Date.now() - 70000, expiresAt: Date.now() - 10000 },
  ]) {
    const f = fixture();
    await assert.rejects(f.gateway.handle(signed(command('espeon', patch))));
    assert.equal(f.messages.length, 0);
  }
});
test('cross-application artifacts are rejected before execution', () => {
  const c = command();
  c.artifacts = [
    {
      scope: artifactScope('eevee', 'eevee', '42', 'same-resource'),
      digest: 'a'.repeat(64),
      size: 2,
    },
  ];
  assert.throws(
    () => sign(c, espeonKey),
    (e) => e.status === 403,
  );
});
test('shared dispatch has one worker port with distinct jobs/results/events/artifact scope', async () => {
  const f = fixture();
  const calls = [];
  const dispatch = createDispatcher({
    applications: profiles,
    state: f.state,
    worker: {
      async execute(...args) {
        calls.push(args);
        return { passes: 1, failures: 0, completeTrace: 'synthetic' };
      },
    },
  });
  const id = randomUUID();
  const a = command('eevee', { executionId: id }),
    b = command('espeon', { executionId: id });
  await f.gateway.handle(signed(a));
  await f.gateway.handle(signed(b));
  for (const m of f.messages) await dispatch(m.e);
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0][0], calls[1][0]);
  assert.notEqual(calls[0][3].artifactScope, calls[1][3].artifactScope);
  for (const c of [a, b]) {
    const r = await f.state.get(keyFor(c));
    assert.equal(r.status, 'completed');
    assert.ok(
      r.events.every(
        (e) => e.application === c.application && e.subject === c.subject,
      ),
    );
  }
});
test('request replay and duplicate queue deliveries cannot run a worker twice', async () => {
  const f = fixture(),
    e = signed(command());
  await f.gateway.handle(e);
  await assert.rejects(f.gateway.handle(e), (x) => x.status === 409);
  let count = 0;
  const dispatch = createDispatcher({
    applications: profiles,
    state: f.state,
    worker: {
      async execute() {
        count++;
        return {};
      },
    },
  });
  await dispatch(e);
  await dispatch(e);
  assert.equal(count, 1);
});
test('unaccepted signed queue injection is rejected', async () => {
  const f = fixture();
  let ran = false;
  const dispatch = createDispatcher({
    applications: profiles,
    state: f.state,
    worker: {
      async execute() {
        ran = true;
      },
    },
  });
  await assert.rejects(dispatch(signed(command())), (e) => e.status === 403);
  assert.equal(ran, false);
});
for (const operation of ['read', 'cancel'])
  test(
    operation + ' cannot cross application, actor, resource or module',
    async () => {
      const f = fixture(),
        owner = command();
      await f.gateway.handle(signed(owner));
      for (const patch of [
        { application: 'eevee', realm: 'eevee', module: 'assignments' },
        { subject: '43' },
        { resource: 'other' },
      ]) {
        const c = command('espeon', {
          ...owner,
          ...patch,
          operation,
          requestId: randomUUID(),
        });
        await assert.rejects(
          f.gateway.handle(signed(c)),
          (e) => e.status === 404,
        );
      }
      assert.equal(f.cancels.length, 0);
    },
  );
test('pending cancellation never starts or deletes a foreign job', async () => {
  const f = fixture(),
    c = command();
  await f.gateway.handle(signed(c));
  const cancelled = await f.gateway.handle(
    signed({ ...c, operation: 'cancel', requestId: randomUUID() }),
  );
  assert.equal(cancelled.status, 'cancelled');
  let ran = false;
  const dispatch = createDispatcher({
    applications: profiles,
    state: f.state,
    worker: {
      async execute() {
        ran = true;
      },
    },
  });
  await dispatch(signed(c));
  assert.equal(ran, false);
  assert.equal(f.cancels.length, 0);
});
test('running cancellation is scoped and late completion cannot replace cancelled result', async () => {
  const f = fixture(),
    c = command();
  await f.gateway.handle(signed(c));
  let finish;
  const dispatch = createDispatcher({
    applications: profiles,
    state: f.state,
    worker: {
      execute() {
        return new Promise((r) => {
          finish = r;
        });
      },
    },
  });
  const work = dispatch(signed(c));
  while (!finish) await new Promise((r) => setImmediate(r));
  const result = await f.gateway.handle(
    signed({ ...c, operation: 'cancel', requestId: randomUUID() }),
  );
  assert.equal(result.status, 'cancelled');
  assert.deepEqual(f.cancels, [jobName(c.application, c.executionId)]);
  finish({ passes: 1 });
  await work;
  assert.equal((await f.state.get(keyFor(c))).status, 'cancelled');
});
test('failed cancellation is explicitly unconfirmed, never acknowledged cancelled', async () => {
  const f = fixture(),
    c = command();
  await f.gateway.handle(signed(c));
  await f.state.transition(keyFor(c), ['pending'], { status: 'running' });
  f.queue.cancel = async () => {
    throw Error('synthetic unavailable');
  };
  await assert.rejects(
    f.gateway.handle(
      signed({ ...c, operation: 'cancel', requestId: randomUUID() }),
    ),
    (e) => e.status === 503 && e.executionId === c.executionId,
  );
  assert.equal((await f.state.get(keyFor(c))).status, 'cancelling');
});
test('client binds identity from trusted application config and ignores caller application override', async () => {
  let body;
  const client = createClient({
    application: 'espeon',
    realm: 'espeon',
    key: espeonKey,
    endpoint: 'http://127.0.0.1:3031/platform/v1/commands',
    fetch: async (_, init) => {
      body = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({ ...body.command, status: 'pending' }),
      };
    },
  });
  await client.execute(principal('espeon'), {
    module: 'sql-lab',
    resource: 'same-resource',
    application: 'eevee',
    workerType: 'node_default_postgresql',
    workerData: { files: {} },
  });
  assert.equal(body.command.application, 'espeon');
  await assert.rejects(
    client.execute(principal('eevee'), {
      module: 'sql-lab',
      resource: 'x',
      workerType: 'node_default_postgresql',
      workerData: {},
    }),
    (e) => e.status === 403,
  );
});
test('client rejects cross-scope responses and reports identifiers on uncertain network outcomes', async () => {
  const opts = {
    application: 'espeon',
    realm: 'espeon',
    key: espeonKey,
    endpoint: 'http://localhost:3031/platform/v1/commands',
  };
  const input = {
    module: 'sql-lab',
    resource: 'x',
    workerType: 'node_default_postgresql',
    workerData: {},
  };
  await assert.rejects(
    createClient({
      ...opts,
      fetch: async () => ({
        ok: true,
        json: async () => ({ application: 'eevee' }),
      }),
    }).execute(principal('espeon'), input),
    (e) => e.status === 403,
  );
  await assert.rejects(
    createClient({
      ...opts,
      fetch: async () => {
        throw Error('network');
      },
    }).execute(principal('espeon'), input),
    (e) => e.status === 503 && !!e.executionId,
  );
  assert.throws(() =>
    createClient({ ...opts, endpoint: 'http://remote.invalid' }),
  );
});
test('canonical payload and application namespaces are deterministic and bounded', () => {
  assert.equal(
    canonical({ b: 2, a: 1 }),
    '"unexpected"'.replace('"unexpected"', '{"a":1,"b":2}'),
  );
  assert.notEqual(
    artifactScope('eevee', 'eevee', '1', 'a'),
    artifactScope('espeon', 'espeon', '1', 'a'),
  );
  assert.ok(jobName('a'.repeat(32), randomUUID()).length <= 63);
  assert.throws(() => canonical(JSON.parse('{"__proto__":1}')));
});

test('artifact namespaces isolate modules of the same actor and resource', () => {
  assert.notEqual(
    artifactScope('espeon', 'espeon', '42', 'same-resource', 'sql-lab'),
    artifactScope('espeon', 'espeon', '42', 'same-resource', 'other'),
  );
});
test('concurrent stale event snapshots preserve distinct transitions', async () => {
  const state = createMemoryState(),
    c = command();
  const initial = { ...c, status: 'running', events: [{ eventId: 'initial' }] };
  await state.create(keyFor(c), initial);
  await Promise.all(
    ['one', 'two'].map((eventId) =>
      state.transition(keyFor(c), ['running'], {
        events: [...initial.events, { eventId }],
      }),
    ),
  );
  assert.deepEqual(
    (await state.get(keyFor(c))).events.map((e) => e.eventId),
    ['initial', 'one', 'two'],
  );
});

for (const racedStatus of ['running', 'completed'])
  test(
    'pending cancellation racing with ' +
      racedStatus +
      ' preserves intent or terminal result',
    async () => {
      const f = fixture(),
        c = command();
      await f.gateway.handle(signed(c));
      const transition = f.state.transition.bind(f.state);
      let raced = false;
      f.state.transition = async (key, allowed, patch) => {
        if (
          !raced &&
          allowed.includes('pending') &&
          patch.status === 'cancelled'
        ) {
          raced = true;
          await transition(key, ['pending'], { status: racedStatus });
        }
        return transition(key, allowed, patch);
      };
      const result = await f.gateway.handle(
        signed({ ...c, operation: 'cancel', requestId: randomUUID() }),
      );
      assert.equal(
        result.status,
        racedStatus === 'completed' ? 'completed' : 'cancelled',
      );
      assert.equal(f.cancels.length, racedStatus === 'completed' ? 0 : 1);
      if (f.cancels.length)
        assert.equal(f.cancels[0], jobName(c.application, c.executionId));
    },
  );
test('job names normalize UUIDs before Kubernetes DNS use', () => {
  const id = 'ABCDEF12-1234-4234-8234-ABCDEF123456';
  assert.equal(jobName('espeon', id), jobName('espeon', id.toLowerCase()));
  assert.match(jobName('espeon', id), /^[a-z0-9-]+$/);
});

test('registered sibling module cannot read/cancel or attach another module artifacts', async () => {
  const f = fixture(),
    c = command();
  const apps = {
    ...profiles,
    espeon: { ...profiles.espeon, modules: ['sql-lab', 'sibling'] },
  };
  const gateway = createGateway({
    applications: apps,
    state: f.state,
    queue: f.queue,
  });
  await gateway.handle(signed(c));
  for (const operation of ['read', 'cancel'])
    await assert.rejects(
      gateway.handle(
        signed({ ...c, module: 'sibling', operation, requestId: randomUUID() }),
      ),
      (e) => e.status === 404,
    );
  assert.equal(f.cancels.length, 0);
  assert.throws(
    () =>
      signed(
        command('espeon', {
          artifacts: [
            {
              scope: artifactScope(
                'espeon',
                'espeon',
                '42',
                'same-resource',
                'sibling',
              ),
              digest: 'a'.repeat(64),
              size: 2,
            },
          ],
        }),
      ),
    (e) => e.status === 403,
  );
});
test('job identity binds the full application and execution identifiers with a strong namespace', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  const a = jobName('long-common-prefix-application-a', id),
    b = jobName('long-common-prefix-application-b', id);
  assert.notEqual(a, b);
  assert.match(a, /^ep-[a-f0-9]{60}$/);
  assert.equal(a.length, 63);
  assert.notEqual(
    a,
    jobName(
      'long-common-prefix-application-a',
      '12345678-1234-4234-8234-123456789abd',
    ),
  );
});
