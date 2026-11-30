import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import {
  seedLearningActivities,
  LearningSeedItem,
  ActivitySeedManager,
} from './activity-seed';

const actor = { userId: 9, role: 'professor' };
const experienceId = 'learning-exercises',
  classId = 101;
const privateMarker = 'synthetic-private-answer-never-in-result';
const quiz = (sourceKey = 'quiz:sql:v1'): LearningSeedItem => ({
  sourceKey,
  definition: {
    kind: 'quiz',
    title: 'Synthetic quiz',
    description: 'Public description',
    published: true,
    feedbackReleased: true,
    maxAttempts: 3,
    startDate: '2026-01-01T00:00:00Z',
    dueDate: '2026-12-31T00:00:00Z',
    questions: [
      {
        id: 'q1',
        prompt: 'Synthetic prompt',
        choices: [{ id: 'a', text: '42' }],
        correctChoiceId: 'a',
        explanation: privateMarker,
      },
    ],
  },
});
function fixture() {
  let rows: any[] = [],
    bindings: any[] = [],
    attempts: any[] = [],
    sequence = 1;
  const calls: Array<{ sql: string; values: any[] }> = [];
  const manager: ActivitySeedManager = {
    query: jest.fn(async (statement, values = []) => {
      const sql = statement.replace(/\s+/g, ' ').trim();
      calls.push({ sql, values: structuredClone(values) });
      const metadata = (row: any) => ({
        id: row.id,
        classId: row.classId,
        title: row.title,
        kind: row.kind,
      });
      if (sql.startsWith('SELECT pg_advisory_xact_lock')) return [];
      if (
        sql.startsWith(
          'SELECT "providerId", "activityId", "classId" FROM activity_experience_binding',
        )
      )
        return structuredClone(
          bindings.filter(
            (row) =>
              row.experienceId === values[0] &&
              row.classId === values[1] &&
              row.sourceKey === values[2],
          ),
        );
      if (
        sql.startsWith(
          'SELECT id, "classId", title, kind FROM learning_activity WHERE id=',
        )
      )
        return rows.filter((row) => row.id === values[0]).map(metadata);
      if (
        sql.startsWith(
          'SELECT id, "classId", title, kind FROM learning_activity WHERE "classId"=',
        )
      )
        return rows
          .filter(
            (row) =>
              row.classId === values[0] &&
              row.title === values[1] &&
              row.kind === values[2],
          )
          .slice(0, 2)
          .map(metadata);
      if (
        sql.startsWith(
          'SELECT "classId", "sourceKey" FROM activity_experience_binding',
        )
      )
        return structuredClone(
          bindings.filter(
            (row) =>
              row.providerId === 'learning' &&
              row.activityId === values[0] &&
              row.experienceId === values[1],
          ),
        );
      if (sql.startsWith('INSERT INTO learning_activity')) {
        const row = {
          id: sequence++,
          classId: values[0],
          kind: values[1],
          title: values[2],
          description: values[3],
          published: false,
          startDate: values[4],
          dueDate: values[5],
          maxAttempts: values[6],
          feedbackReleased: false,
          practice: JSON.parse(values[7] ?? 'null'),
          questions: JSON.parse(values[8] ?? 'null'),
          createdAt: 'synthetic-fixed-time',
        };
        rows.push(row);
        return [metadata(row)];
      }
      if (sql.startsWith('INSERT INTO activity_experience_binding')) {
        const row = {
          providerId: 'learning',
          activityId: values[0],
          experienceId: values[1],
          classId: values[2],
          sourceKey: values[3],
        };
        if (
          bindings.some(
            (old) =>
              (old.providerId === row.providerId &&
                old.activityId === row.activityId &&
                old.experienceId === row.experienceId) ||
              (old.experienceId === row.experienceId &&
                old.classId === row.classId &&
                old.sourceKey === row.sourceKey),
          )
        )
          throw Object.assign(new Error('Synthetic unique violation'), {
            code: '23505',
          });
        bindings.push(row);
        return [];
      }
      throw new Error(`Unexpected synthetic SQL: ${sql}`);
    }),
  };
  return {
    manager,
    calls,
    rows: () => rows,
    bindings: () => bindings,
    attempts: () => attempts,
    existing: (row: any) => {
      const added = {
        id: sequence++,
        classId,
        kind: 'quiz',
        title: 'Synthetic quiz',
        description: 'Staff-edited description',
        published: true,
        startDate: null,
        dueDate: null,
        maxAttempts: 7,
        feedbackReleased: true,
        practice: null,
        questions: [{ correctChoiceId: privateMarker }],
        createdAt: 'unchanged-original-time',
        ...row,
      };
      rows.push(added);
      return added;
    },
    binding: (row: any) =>
      bindings.push({
        providerId: 'learning',
        experienceId,
        classId,
        sourceKey: 'quiz:sql:v1',
        ...row,
      }),
    attempt: (row: any) => attempts.push(structuredClone(row)),
    async transaction(callback: () => Promise<unknown>) {
      const old = structuredClone({ rows, bindings, attempts });
      try {
        return await callback();
      } catch (error) {
        ({ rows, bindings, attempts } = old);
        throw error;
      }
    },
  };
}
const input = (f: ReturnType<typeof fixture>, activities = [quiz()]) => ({
  manager: f.manager,
  actor,
  experienceId,
  classId,
  activities,
});

it('creates a draft and immutable mapping, preserving new private content only in canonical storage', async () => {
  const f = fixture(),
    item = quiz();
  const result = await seedLearningActivities(input(f, [item]));
  expect(result).toEqual([
    {
      sourceKey: item.sourceKey,
      activityId: '1',
      action: 'create',
      title: item.definition.title,
      kind: 'quiz',
    },
  ]);
  expect(f.rows()[0]).toMatchObject({
    published: false,
    feedbackReleased: false,
    maxAttempts: 3,
    questions: item.definition.questions,
    startDate: item.definition.startDate,
    dueDate: item.definition.dueDate,
  });
  expect(f.bindings()).toEqual([
    {
      providerId: 'learning',
      activityId: '1',
      experienceId,
      classId,
      sourceKey: item.sourceKey,
    },
  ]);
  expect(JSON.stringify(result)).not.toContain(privateMarker);
  expect(Object.keys(result[0]).sort()).toEqual([
    'action',
    'activityId',
    'kind',
    'sourceKey',
    'title',
  ]);
});
it('keeps mapped renamed activities and all answers/attempts byte-for-byte on repeated seeding', async () => {
  const f = fixture(),
    row = f.existing({ title: 'Teacher renamed the quiz' });
  f.binding({ activityId: String(row.id) });
  f.attempt({
    id: 1,
    activityId: row.id,
    userId: 23,
    answers: [{ questionId: 'q1', choiceId: 'b' }],
    score: 0.25,
    createdAt: 'original-attempt-time',
  });
  const before = JSON.stringify({
    rows: f.rows(),
    bindings: f.bindings(),
    attempts: f.attempts(),
  });
  const first = await seedLearningActivities(input(f));
  const second = await seedLearningActivities(input(f));
  expect(second).toEqual(first);
  expect(first[0]).toMatchObject({
    activityId: String(row.id),
    action: 'keep',
    title: row.title,
  });
  expect(
    JSON.stringify({
      rows: f.rows(),
      bindings: f.bindings(),
      attempts: f.attempts(),
    }),
  ).toBe(before);
  expect(f.calls.every((call) => call.sql.startsWith('SELECT'))).toBe(true);
  expect(
    f.calls.some(
      (call) =>
        call.sql.includes('learning_quiz_attempt') ||
        call.sql.includes('questions'),
    ),
  ).toBe(false);
});
it('links a unique existing same-class title/kind without updating its schedule or teacher content', async () => {
  const f = fixture(),
    row = f.existing({});
  const before = JSON.stringify(row);
  const result = await seedLearningActivities(input(f));
  expect(result[0]).toMatchObject({
    activityId: String(row.id),
    action: 'link',
  });
  expect(JSON.stringify(row)).toBe(before);
  expect(f.rows()).toHaveLength(1);
  expect(f.bindings()).toHaveLength(1);
});
it('uses explicit IDs to disambiguate an existing title while binding map takes precedence on re-entry', async () => {
  const f = fixture();
  f.existing({});
  const chosen = f.existing({});
  const item = { ...quiz(), existingActivityId: String(chosen.id) };
  expect((await seedLearningActivities(input(f, [item])))[0]).toMatchObject({
    activityId: String(chosen.id),
    action: 'link',
  });
  chosen.title = 'Renamed after mapping';
  item.existingActivityId = '1';
  expect((await seedLearningActivities(input(f, [item])))[0]).toMatchObject({
    activityId: String(chosen.id),
    title: chosen.title,
    action: 'keep',
  });
});
it.each([true, false])(
  'rejects a quiz source explicitly pointed at an existing practice without changing it (preview=%s)',
  async (preview) => {
    const f = fixture();
    const row = f.existing({
      kind: 'practice',
      questions: null,
      practice: { lab: 'architecture', tasks: [] },
    });
    const before = JSON.stringify(f.rows());
    await expect(
      seedLearningActivities({
        ...input(f, [{ ...quiz(), existingActivityId: String(row.id) }]),
        preview,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(JSON.stringify(f.rows())).toBe(before);
    expect(f.bindings()).toHaveLength(0);
  },
);
it('previews create/link/keep with no SQL side effects, locks, answers or content', async () => {
  const f = fixture();
  const keep = f.existing({ title: 'Teacher title' }),
    link = f.existing({
      kind: 'practice',
      title: 'Existing SQL practice',
      questions: null,
      practice: { setupSql: privateMarker },
    });
  f.binding({ activityId: String(keep.id) });
  const activities = [
    quiz(),
    {
      sourceKey: 'practice:existing',
      definition: {
        kind: 'practice' as const,
        title: link.title,
        description: '',
        practice: { privateMarker },
      },
    },
    {
      sourceKey: 'practice:new',
      definition: {
        kind: 'practice' as const,
        title: 'New unit conversion',
        description: '',
        practice: { lab: 'architecture', tasks: [] },
      },
    },
  ];
  const before = JSON.stringify({ rows: f.rows(), bindings: f.bindings() });
  const result = await seedLearningActivities({
    ...input(f, activities),
    preview: true,
  });
  expect(result.map((row) => [row.action, row.activityId])).toEqual([
    ['keep', String(keep.id)],
    ['link', String(link.id)],
    ['create', null],
  ]);
  expect(
    f.calls.every(
      (call) =>
        call.sql.startsWith('SELECT') && !call.sql.includes('pg_advisory'),
    ),
  ).toBe(true);
  expect(JSON.stringify({ rows: f.rows(), bindings: f.bindings() })).toBe(
    before,
  );
  expect(JSON.stringify(result)).not.toContain(privateMarker);
});
it('preserves SQL/architecture practice definitions only when creating a new draft', async () => {
  const f = fixture();
  const activities: LearningSeedItem[] = ['sql', 'architecture'].map((lab) => ({
    sourceKey: `practice:${lab}`,
    definition: {
      kind: 'practice',
      title: `Synthetic ${lab}`,
      description: '',
      practice: {
        lab,
        setupSql: lab === 'sql' ? privateMarker : undefined,
        tasks: [{ id: 'one', prompt: 'Public task', expectedRows: '[[42]]' }],
      },
    },
  }));
  await seedLearningActivities(input(f, activities));
  const before = JSON.stringify(f.rows());
  await seedLearningActivities(
    input(
      f,
      activities.map((item) => ({
        ...item,
        definition: { ...item.definition, practice: { changed: true } },
      })),
    ),
  );
  expect(JSON.stringify(f.rows())).toBe(before);
  expect(f.rows().map((row) => row.practice)).toEqual(
    activities.map((item) =>
      JSON.parse(JSON.stringify(item.definition.practice)),
    ),
  );
});
it('rejects cross-class IDs, definition class changes and malformed IDs before creating a binding', async () => {
  const f = fixture(),
    foreign = f.existing({ classId: 202 });
  await expect(
    seedLearningActivities(
      input(f, [{ ...quiz(), existingActivityId: foreign.id }]),
    ),
  ).rejects.toBeInstanceOf(BadRequestException);
  for (const id of ['0', '01', '1.5', '-1', '1 OR 1=1', 2147483648])
    await expect(
      seedLearningActivities(input(f, [{ ...quiz(), existingActivityId: id }])),
    ).rejects.toBeInstanceOf(BadRequestException);
  await expect(
    seedLearningActivities(
      input(f, [
        { ...quiz(), definition: { ...quiz().definition, classId: 202 } },
      ]),
    ),
  ).rejects.toBeInstanceOf(BadRequestException);
  expect(f.bindings()).toHaveLength(0);
  expect(f.rows()).toHaveLength(1);
});
it('rejects malformed authority/context/source keys without any database call', async () => {
  for (const change of [
    { actor: { ...actor, role: 'aluno' } },
    { actor: { ...actor, userId: 0 } },
    { experienceId: 'bad/provider' },
    { classId: 0 },
    { activities: [quiz(), quiz()] },
  ]) {
    const f = fixture();
    await expect(
      seedLearningActivities({ ...input(f), ...change }),
    ).rejects.toBeDefined();
    expect(f.calls).toHaveLength(0);
  }
  const f = fixture();
  await expect(
    seedLearningActivities({ ...input(f), actor: { ...actor, role: 'aluno' } }),
  ).rejects.toBeInstanceOf(ForbiddenException);
});
it('fails ambiguous matches and rolls back earlier creates in the caller transaction', async () => {
  const f = fixture();
  f.existing({});
  f.existing({});
  const before = JSON.stringify(f.rows());
  const first: LearningSeedItem = {
    sourceKey: 'practice:new',
    definition: {
      kind: 'practice',
      title: 'Would be rolled back',
      description: '',
      practice: { lab: 'sql' },
    },
  };
  await expect(
    f.transaction(() => seedLearningActivities(input(f, [first, quiz()]))),
  ).rejects.toBeInstanceOf(ConflictException);
  expect(JSON.stringify(f.rows())).toBe(before);
  expect(f.bindings()).toHaveLength(0);
});
it('rejects stale mappings and multiple source aliases instead of remapping or overwriting', async () => {
  const stale = fixture();
  stale.binding({ activityId: '999' });
  await expect(seedLearningActivities(input(stale))).rejects.toBeInstanceOf(
    ConflictException,
  );
  expect(stale.rows()).toHaveLength(0);
  const f = fixture(),
    row = f.existing({});
  f.binding({ sourceKey: 'original-source', activityId: String(row.id) });
  await expect(seedLearningActivities(input(f))).rejects.toBeInstanceOf(
    ConflictException,
  );
  expect(f.bindings()).toHaveLength(1);
  const empty = fixture();
  await expect(
    seedLearningActivities({
      ...input(empty, [quiz('one'), quiz('two')]),
      preview: true,
    }),
  ).rejects.toBeInstanceOf(ConflictException);
});

const rehearsalUrl = process.env.SYNTHETIC_ACTIVITY_SEED_URL;
(rehearsalUrl ? it : it.skip)(
  'roundtrips real PostgreSQL canonical bytes/attempts and repeated draft seeding in a rollback-only synthetic schema',
  async () => {
    const target = new URL(rehearsalUrl!);
    if (
      !['127.0.0.1', 'localhost'].includes(target.hostname) ||
      !/^\/synthetic_[a-z0-9_]+$/.test(target.pathname)
    )
      throw new Error(
        'Only an explicit loopback synthetic_* database is allowed',
      );
    const client = new Client({
      connectionString: rehearsalUrl,
      connectionTimeoutMillis: 5000,
      query_timeout: 5000,
    });
    const schema = `synthetic_seed_${randomUUID().replaceAll('-', '')}`;
    const manager: ActivitySeedManager = {
      query: async (sql, values) => (await client.query(sql, values)).rows,
    };
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET LOCAL search_path TO "${schema}"`);
      await client.query(`CREATE TABLE learning_activity(id serial PRIMARY KEY,"classId" integer NOT NULL,kind varchar(20) NOT NULL,title varchar(160) NOT NULL,description text NOT NULL,published boolean NOT NULL,"startDate" timestamptz,"dueDate" timestamptz,"maxAttempts" integer NOT NULL,"feedbackReleased" boolean NOT NULL,practice jsonb,questions jsonb,"createdAt" timestamptz NOT NULL DEFAULT now());
      CREATE TABLE activity_experience_binding("providerId" varchar(64) NOT NULL,"activityId" varchar(128) NOT NULL,"experienceId" varchar(64) NOT NULL,"classId" integer NOT NULL,"sourceKey" varchar(160),PRIMARY KEY("providerId","activityId","experienceId"),UNIQUE("experienceId","classId","sourceKey"));
      CREATE TABLE learning_quiz_attempt(id serial PRIMARY KEY,"activityId" integer REFERENCES learning_activity(id),answers jsonb,score double precision);`);
      const options = {
        manager,
        actor,
        experienceId,
        classId,
        activities: [quiz()],
      };
      expect(
        (await seedLearningActivities({ ...options, preview: true }))[0],
      ).toMatchObject({ action: 'create', activityId: null });
      const created = await seedLearningActivities(options),
        id = created[0].activityId;
      await client.query(
        'UPDATE learning_activity SET title=$1,published=true WHERE id=$2',
        ['Teacher renamed without losing answers', id],
      );
      await client.query(
        'INSERT INTO learning_quiz_attempt("activityId",answers,score) VALUES ($1,$2::jsonb,0.5)',
        [id, JSON.stringify([{ questionId: 'q1', choiceId: 'b' }])],
      );
      const before = (
        await client.query(
          'SELECT row_to_json(a)::text AS bytes FROM learning_activity a',
        )
      ).rows;
      const attempts = (
        await client.query(
          'SELECT row_to_json(a)::text AS bytes FROM learning_quiz_attempt a',
        )
      ).rows;
      expect((await seedLearningActivities(options))[0]).toMatchObject({
        activityId: id,
        action: 'keep',
        title: 'Teacher renamed without losing answers',
      });
      expect(
        (
          await client.query(
            'SELECT row_to_json(a)::text AS bytes FROM learning_activity a',
          )
        ).rows,
      ).toEqual(before);
      expect(
        (
          await client.query(
            'SELECT row_to_json(a)::text AS bytes FROM learning_quiz_attempt a',
          )
        ).rows,
      ).toEqual(attempts);
      expect(
        (
          await client.query(
            'SELECT count(*)::int AS count FROM activity_experience_binding',
          )
        ).rows[0].count,
      ).toBe(1);
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      await client.end();
    }
  },
);
