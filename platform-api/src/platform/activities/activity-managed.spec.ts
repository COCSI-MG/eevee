import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ClassAccessService } from 'src/auth/class-access.service';
import { LearningActivityService } from 'src/learning-activity/learning-activity.service';
import { LearningActivity } from 'src/learning-activity/entities/learning-activity.entity';
import { LearningQuizAttempt } from 'src/learning-activity/entities/learning-quiz-attempt.entity';
import { UserClass } from 'src/user-class/entities/user-class.entity';
import { UserRole } from 'src/user/user-role';
import { ActivityService } from './activity.service';

const operationId = '550e8400-e29b-41d4-a716-446655440000';
const moduleAuthority = {
  moduleId: 'learning-exercises',
  providerIds: ['learning'],
  authoringProviderIds: ['learning'],
  experienceId: 'learning-exercises',
};
const questions = [
  {
    id: 'q1',
    prompt: 'Choose',
    choices: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ],
    correctChoiceId: 'a',
    explanation: 'PRIVATE_STORED_EXPLANATION',
  },
];
const definition = () => ({
  kind: 'quiz',
  title: 'Original curriculum quiz',
  description: 'Original description',
  published: false,
  startDate: null,
  dueDate: null,
  maxAttempts: 3,
  feedbackReleased: false,
  practice: null,
  questions: structuredClone(questions),
});

function fixture() {
  let actor: any = {
      userId: 23,
      email: 'student@example.test',
      role: UserRole.STUDENT,
    },
    tail = Promise.resolve(),
    loseAck = false,
    failReceipt = false;
  const classes = new Map([
    [
      101,
      {
        id: 101,
        name: 'Existing class',
        description: 'Teacher edited class',
        teacherId: 9, activityModules: ['eevee','learning-exercises'],
      },
    ],
    [202, { id: 202, name: 'Foreign class', teacherId: 20, activityModules: ['eevee','learning-exercises'] }],
  ]);
  const enrollments = new Set(['23:101', '9:101']);
  let state: any = {
    rows: new Map([
      [
        31,
        {
          ...definition(),
          id: 31,
          classId: 101,
          title: 'Teacher edited quiz',
          published: true,
        },
      ],
      [41, { ...definition(), id: 41, classId: 202, published: true }],
    ]),
    attempts: [
      {
        id: 71,
        activityId: 31,
        userId: 23,
        attempt: 1,
        score: 0.5,
        answers: [{ questionId: 'q1', choiceId: 'b' }],
        createdAt: new Date('2026-01-01T00:00:00Z'),
      },
    ],
    receipts: new Map(),
    bindings: [],
  };
  const calls: Array<{ sql: string; params: any[] }> = [];
  const request = { getUser: () => actor };
  function managerFor(snapshot: any) {
    const manager: any = {
      query: jest.fn(async (statement: string, params: any[] = []) => {
        const sql = statement.replace(/\s+/g, ' ').trim();
        calls.push({ sql, params });
        if (sql.startsWith('SELECT pg_advisory')) return [];
        if (sql.includes('FROM activity_submission_receipt')) {
          const row = snapshot.receipts.get(JSON.stringify(params));
          return row ? [row] : [];
        }
        if (sql.startsWith('INSERT INTO activity_submission_receipt')) {
          if (failReceipt) {
            failReceipt = false;
            throw Error('Synthetic receipt write failure');
          }
          snapshot.receipts.set(JSON.stringify(params.slice(0, 3)), {
            payloadHash: params[3],
            result: JSON.parse(params[4]),
          });
          return [];
        }
        if (sql.includes('FROM activity_experience_binding')) {
          if (sql.includes('WHERE "experienceId"=$1'))
            return snapshot.bindings.filter(
              (b) =>
                b.experienceId === params[0] &&
                b.classId === params[1] &&
                b.sourceKey === params[2],
            );
          if (sql.includes('"activityId"=$1 AND "experienceId"=$2'))
            return snapshot.bindings.filter(
              (b) => b.activityId === params[0] && b.experienceId === params[1],
            );
          if (sql.includes('"activityId"=$1 AND "classId"=$2'))
            return snapshot.bindings.filter(
              (b) => b.activityId === params[0] && b.classId === params[1],
            );
          return snapshot.bindings.filter((b) => b.classId === params[0]);
        }
        if (sql.startsWith('INSERT INTO activity_experience_binding')) {
          snapshot.bindings.push({
            providerId: 'learning',
            activityId: params[0],
            experienceId: params[1],
            classId: params[2],
            sourceKey: params[3],
          });
          return [];
        }
        if (sql.includes('FROM learning_activity')) {
          if (sql.includes('WHERE id=$1'))
            return snapshot.rows.has(params[0])
              ? [snapshot.rows.get(params[0])]
              : [];
          return [...snapshot.rows.values()].filter(
            (a: any) =>
              a.classId === params[0] &&
              a.title === params[1] &&
              a.kind === params[2],
          );
        }
        if (sql.startsWith('SELECT id,name,description FROM class'))
          return [...classes.values()]
            .filter(
              (c) =>
                actor.role === UserRole.ADMIN || c.teacherId === actor.userId,
            )
            .map(({ id, name, description }) => ({ id, name, description }));
        throw Error('Unexpected managed-learning synthetic SQL: ' + sql);
      }),
      findOne: jest.fn(
        async (_entity: any, { where }: any) => classes.get(where.id) ?? null,
      ),
      exists: jest.fn(async (entity: any, { where }: any) =>
        entity === UserClass
          ? enrollments.has(`${where.userId}:${where.classId}`)
          : snapshot.attempts.some((a) => a.activityId === where.activityId),
      ),
      count: jest.fn(
        async (_entity: any, { where }: any) =>
          snapshot.attempts.filter(
            (a) =>
              a.activityId === where.activityId && a.userId === where.userId,
          ).length,
      ),
      create: jest.fn((_entity: any, value: any) => ({ ...value })),
      save: jest.fn(async (entity: any, value: any) => {
        if (entity === LearningQuizAttempt) {
          const saved = {
            ...value,
            id: Math.max(70, ...snapshot.attempts.map((a) => a.id)) + 1,
            createdAt: new Date('2026-02-01T00:00:00Z'),
          };
          snapshot.attempts.push(saved);
          return saved;
        }
        snapshot.rows.set(value.id, { ...value });
        return value;
      }),
      getRepository: jest.fn((entity: any) =>
        entity === LearningQuizAttempt
          ? {
              find: async ({ where }: any) =>
                snapshot.attempts.filter(
                  (a) =>
                    a.activityId === where.activityId &&
                    (where.userId === undefined || a.userId === where.userId),
                ),
            }
          : {
              createQueryBuilder: () => {
                let id: number;
                const query: any = {
                  addSelect: () => query,
                  where: (_sql: any, params: any) => {
                    id = params.id;
                    return query;
                  },
                  setLock: () => query,
                  getOne: async () => snapshot.rows.get(id) ?? null,
                };
                return query;
              },
            },
      ),
    };
    return manager;
  }
  const db: any = {
    get manager() {
      return managerFor(state);
    },
    getRepository: (entity: any) => managerFor(state).getRepository(entity),
    query: (sql: string, params: any[]) => managerFor(state).query(sql, params),
    transaction: (run: any) => {
      const operation = tail.then(async () => {
        const staged = structuredClone(state),
          manager = managerFor(staged);
        const result = await run(manager);
        state = staged;
        if (loseAck) {
          loseAck = false;
          throw Error('Synthetic lost commit acknowledgement');
        }
        return result;
      });
      tail = operation.catch(() => {});
      return operation;
    },
  };
  const activities = {
    find: jest.fn(async ({ where }: any) =>
      [...state.rows.values()].filter((a: any) => a.classId === where.classId),
    ),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
  };
  const learning = new LearningActivityService(
    activities as any,
    db,
    request as any,
  );
  const submit = jest.spyOn(learning, 'submitWithManager');
  const access = new ClassAccessService(
    { findOne: async ({ where }: any) => classes.get(where.id) ?? null } as any,
    {
      findOne: async ({ where }: any) =>
        enrollments.has(`${where.userId}:${where.classId}`) ? {} : null,
    } as any,
    {} as any,
    {} as any,
    request as any,
  );
  const configValues: Record<string, string> = {
    PLATFORM_MODULES_ENABLED: 'learning-exercises',
    PLATFORM_MODULE_DEFINITIONS_JSON: JSON.stringify([
      {
        id: 'learning-exercises',
        label: 'Exercises',
        description: 'Synthetic module',
        route: '/modules/learning-exercises/',
        healthPath: '/modules/learning-exercises/api/healthz',
        status: 'active',
        allowedRoles: [UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN],
      },
    ]),
    ACTIVITY_EXPERIENCES_JSON: JSON.stringify([
      {
        id: 'learning-exercises',
        moduleId: 'learning-exercises',
        label: 'Exercises',
        credentialEnv: 'LEARNING_EXERCISES_CREDENTIAL',
        providerIds: ['learning'],
        authoringProviderIds: ['learning'],
        defaultForProviders: ['learning'],
        routePrefix: '/modules/learning-exercises/',
        routeTemplate: '/modules/learning-exercises/activity/{activityId}',
        capabilitiesAny: [['native.quiz/v1'], ['native.practice/v1']],
      },
    ]),
  };
  const service = new ActivityService(
    { get: (key: string) => configValues[key] } as any,
    db,
    access,
    request as any,
    {} as any,
    learning,
    {} as any,
    {} as any,
    {} as any,
  );
  return {
    service,
    learning,
    submit,
    calls,
    enrollments,
    configValues,
    get state() {
      return state;
    },
    get activity() {
      return state.rows.get(31);
    },
    actor: (userId: number, role: UserRole) => {
      actor = { userId, email: `current-${userId}@example.test`, role };
    },
    loseNextAck: () => {
      loseAck = true;
    },
    failNextReceipt: () => {
      failReceipt = true;
    },
  };
}
const attemptBody = (patch: any = {}) => ({
  classId: '101',
  activityId: '31',
  operationId,
  answers: [{ questionId: 'q1', choiceId: 'a' }],
  ...patch,
});

describe('Managed native-learning module preserves canonical ownership and grades', () => {
  it('requires module provider and authoring authority independently from current staff role', async () => {
    const f = fixture();
    await expect(
      f.service.managedLearning(
        { ...moduleAuthority, providerIds: ['assignments'] },
        'history',
        { classId: '101', activityId: '31' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    f.actor(9, UserRole.TEACHER);
    await expect(
      f.service.managedLearning(
        { ...moduleAuthority, authoringProviderIds: [] },
        'classes',
        {},
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.calls).toHaveLength(0);
  });
  it('keeps authoring content private to the current responsible teacher and denies role/class revocation', async () => {
    const f = fixture();
    await expect(
      f.service.managedLearning(moduleAuthority, 'authoring-context', {
        classId: '101',
        activityId: '31',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    f.actor(20, UserRole.TEACHER);
    await expect(
      f.service.managedLearning(moduleAuthority, 'authoring-context', {
        classId: '101',
        activityId: '31',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.actor(9, UserRole.TEACHER);
    const value = await f.service.managedLearning(
      moduleAuthority,
      'authoring-context',
      { classId: '101', activityId: '31' },
    );
    expect(value.id).toBe(31);
    expect(value.questions[0].correctChoiceId).toBe('a');
    f.actor(9, UserRole.STUDENT);
    await expect(
      f.service.managedLearning(moduleAuthority, 'authoring-context', {
        classId: '101',
        activityId: '31',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('projects student context and preserves unreleased own attempt scores/feedback across the external experience', async () => {
    const f = fixture();
    f.state.attempts.push({
      id: 99,
      activityId: 31,
      userId: 24,
      attempt: 9,
      score: 1,
      answers: [],
    });
    const context = await f.service.context(
      'learning',
      '31',
      '101',
      'learning-exercises',
    );
    expect(context.activity.reference).toEqual({
      providerId: 'learning',
      activityId: '31',
    });
    expect(JSON.stringify(context)).not.toContain('correctChoiceId');
    expect(JSON.stringify(context)).not.toContain('PRIVATE_STORED');
    let history = await f.service.managedLearning(moduleAuthority, 'history', {
      classId: '101',
      activityId: '31',
    });
    expect(history).toHaveLength(1);
    expect(history[0].score).toBeNull();
    expect(history[0].feedback).toBeUndefined();
    f.activity.feedbackReleased = true;
    history = await f.service.managedLearning(moduleAuthority, 'history', {
      classId: '101',
      activityId: '31',
    });
    expect(history[0].score).toBe(0.5);
    expect(history[0].feedback[0].correctChoiceId).toBe('a');
    expect(f.state.attempts).toHaveLength(2);
  });
  it('uses the existing canonical quiz grading path once for repeated or parallel operation IDs', async () => {
    const f = fixture();
    const results = await Promise.all([
      f.service.managedLearning(moduleAuthority, 'attempts', attemptBody()),
      f.service.managedLearning(moduleAuthority, 'attempts', attemptBody()),
    ]);
    expect(JSON.stringify(results[0])).toBe(JSON.stringify(results[1]));
    expect(results[0].score).toBeNull();
    expect(f.submit).toHaveBeenCalledTimes(1);
    expect(f.state.attempts).toHaveLength(2);
    expect(f.state.attempts[1]).toMatchObject({
      activityId: 31,
      userId: 23,
      score: 1,
      attempt: 2,
    });
    expect(f.state.receipts.size).toBe(1);
    expect(
      f.calls.some(
        (c) =>
          c.sql === 'SELECT pg_advisory_xact_lock($1,$2)' &&
          c.params[0] === 31 &&
          c.params[1] === 23,
      ),
    ).toBe(true);
  });
  it('conflicts on changed answers under the same operation without creating another canonical grade', async () => {
    const f = fixture();
    await f.service.managedLearning(moduleAuthority, 'attempts', attemptBody());
    await expect(
      f.service.managedLearning(
        moduleAuthority,
        'attempts',
        attemptBody({ answers: [{ questionId: 'q1', choiceId: 'b' }] }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.submit).toHaveBeenCalledTimes(1);
    expect(f.state.attempts).toHaveLength(2);
  });
  it('commits grade and receipt together and replays a lost commit acknowledgement without grading twice', async () => {
    const f = fixture();
    f.loseNextAck();
    await expect(
      f.service.managedLearning(moduleAuthority, 'attempts', attemptBody()),
    ).rejects.toThrow('lost commit');
    await expect(
      f.service.managedLearning(moduleAuthority, 'attempts', attemptBody()),
    ).resolves.toMatchObject({ attempt: 2, score: null });
    expect(f.submit).toHaveBeenCalledTimes(1);
    expect(f.state.attempts).toHaveLength(2);
    const rollback = fixture();
    rollback.failNextReceipt();
    await expect(
      rollback.service.managedLearning(
        moduleAuthority,
        'attempts',
        attemptBody(),
      ),
    ).rejects.toThrow('receipt write');
    expect(rollback.state.attempts).toHaveLength(1);
    expect(rollback.state.receipts.size).toBe(0);
    await rollback.service.managedLearning(
      moduleAuthority,
      'attempts',
      attemptBody(),
    );
    expect(rollback.state.attempts).toHaveLength(2);
  });
  it('rejects callback grade, actor, question-key and foreign identity spoofing before grading', async () => {
    const f = fixture();
    for (const patch of [
      { score: 1 },
      { userId: 1 },
      { role: 'admin' },
      { providerId: 'assignments' },
      { answers: [{ questionId: 'q1', choiceId: 'a', correctChoiceId: 'a' }] },
      { operationId: '-'.repeat(36) },
    ])
      await expect(
        f.service.managedLearning(
          moduleAuthority,
          'attempts',
          attemptBody(patch),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.submit).not.toHaveBeenCalled();
    expect(f.state.attempts).toHaveLength(1);
  });
  it('rechecks current class/module authority even for a previously completed receipt', async () => {
    const f = fixture();
    await f.service.managedLearning(moduleAuthority, 'attempts', attemptBody());
    f.enrollments.clear();
    await expect(
      f.service.managedLearning(moduleAuthority, 'attempts', attemptBody()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(f.submit).toHaveBeenCalledTimes(1);
    f.enrollments.add('23:101');
    f.configValues.PLATFORM_MODULES_ENABLED = '';
    await expect(
      f.service.managedLearning(moduleAuthority, 'attempts', attemptBody()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(f.state.attempts).toHaveLength(2);
  });
  it('links existing seed IDs without replacing teacher edits or historic grades and is idempotent', async () => {
    const f = fixture();
    f.actor(9, UserRole.TEACHER);
    const before = structuredClone(f.activity),
      priorAttempts = structuredClone(f.state.attempts);
    const body = {
      classId: '101',
      preview: false,
      activities: [
        {
          sourceKey: 'curriculum:architecture:quiz',
          existingActivityId: 31,
          definition: definition(),
        },
      ],
    };
    const first = await f.service.managedLearning(
      moduleAuthority,
      'seed',
      body,
    );
    const again = await f.service.managedLearning(
      moduleAuthority,
      'seed',
      body,
    );
    expect(first[0]).toMatchObject({
      activityId: '31',
      action: 'link',
      title: 'Teacher edited quiz',
    });
    expect(again[0]).toMatchObject({ activityId: '31', action: 'keep' });
    expect(f.activity).toEqual(before);
    expect(f.state.attempts).toEqual(priorAttempts);
    expect(f.state.bindings).toHaveLength(1);
    expect(
      f.calls.some((c) =>
        /^(UPDATE|DELETE|INSERT INTO learning_activity|INSERT INTO learning_quiz_attempt)/.test(
          c.sql,
        ),
      ),
    ).toBe(false);
  });
  it('seed preview is read-only and explicit foreign canonical IDs cannot be attached to another class', async () => {
    const f = fixture();
    f.actor(9, UserRole.TEACHER);
    const body = {
      classId: '101',
      preview: true,
      activities: [
        {
          sourceKey: 'curriculum:quiz',
          existingActivityId: 31,
          definition: definition(),
        },
      ],
    };
    await f.service.managedLearning(moduleAuthority, 'seed', body);
    expect(f.calls.every((c) => c.sql.startsWith('SELECT'))).toBe(true);
    expect(f.state.bindings).toHaveLength(0);
    await expect(
      f.service.managedLearning(moduleAuthority, 'seed', {
        ...body,
        preview: false,
        activities: [{ ...body.activities[0], existingActivityId: 41 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.state.bindings).toHaveLength(0);
  });
  it('retains assessed questions and forbids moving an authored definition into a different class', async () => {
    const f = fixture();
    f.actor(9, UserRole.TEACHER);
    await expect(
      f.service.managedLearning(moduleAuthority, 'authoring-save', {
        classId: '101',
        activityId: '31',
        definition: { ...definition(), classId: 202 },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.managedLearning(moduleAuthority, 'authoring-save', {
        classId: '101',
        activityId: '31',
        definition: {
          ...definition(),
          questions: [{ ...questions[0], prompt: 'Changed after grading' }],
        },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.activity.title).toBe('Teacher edited quiz');
    expect(f.state.attempts).toHaveLength(1);
  });
});
