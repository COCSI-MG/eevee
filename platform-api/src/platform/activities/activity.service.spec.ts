import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ClassAccessService } from 'src/auth/class-access.service';
import { UserRole } from 'src/user/user-role';
import { ModuleSessionService } from '../modules/module-session.service';
import { ActivityService } from './activity.service';

const bindingId = '550e8400-e29b-41d4-a716-446655440000';
const operationId = '550e8400-e29b-41d4-a716-446655440001';
const credential =
  'synthetic-workload-credential-at-least-thirty-two-characters';
const moduleKey = 'synthetic-module-session-key-at-least-thirty-two-characters';
const learningCredential =
  'synthetic-learning-exercises-credential-at-least-thirty-two-characters';
const learningExperience = {
  id: 'learning-exercises',
  moduleId: 'learning-exercises',
  label: 'Abrir práticas e questionários',
  credentialEnv: 'LEARNING_EXERCISES_CREDENTIAL',
  providerIds: ['learning'],
  authoringProviderIds: ['learning'],
  defaultForProviders: ['learning'],
    allowClosedView: true,
  capabilitiesAny: [['native.practice/v1'], ['native.quiz/v1']],
  routePrefix: '/modules/learning-exercises/',
  routeTemplate:
    '/modules/learning-exercises/activity/{activityId}?classId={classId}',
};
const thirdManifest = {
  id: 'chemistry-lab',
  moduleId: 'chemistry-lab',
  endpoint: 'https://chemistry.example.test/api',
  credentialEnv: 'CHEMISTRY_CREDENTIAL',
  schema: 'chemistry.molecule/v1',
  publicContentSchema: {
    type: 'object',
    properties: {
      experiment: { type: 'string', maxLength: 100 },
      steps: {
        type: 'array',
        maxItems: 20,
        items: { type: 'object', properties: { title: { type: 'string' } } },
      },
    },
    required: ['experiment'],
  },
  experience: {
    id: 'molecule-viewer',
    label: 'Molecule viewer',
    routePrefix: '/modules/chemistry-lab/',
    routeTemplate:
      '/modules/chemistry-lab/activity/{activityId}?classId={classId}',
    capabilities: ['chemistry.molecule/v1'],
  },
};
const privateMarker = 'synthetic-staff-only-marker';

function fixture({
  external = false,
  enabled = 'ninetails,chemistry-lab,learning-exercises',
  renderers = [learningExperience],
} = {}) {
  let actor: any = {
    userId: 23,
    email: 'student@example.test',
    role: UserRole.STUDENT,
  };
  const configValues: Record<string, string> = {
    PLATFORM_MODULES_ENABLED: enabled,
    ACTIVITY_PROVIDERS_JSON: JSON.stringify(external ? [thirdManifest] : []),
    ACTIVITY_EXPERIENCES_JSON: JSON.stringify(renderers),
    PLATFORM_MODULE_DEFINITIONS_JSON: JSON.stringify([
      {
        id: 'chemistry-lab',
        label: 'Chemistry',
        description: 'Synthetic reviewed provider',
        route: '/modules/chemistry-lab/',
        healthPath: '/modules/chemistry-lab/api/healthz',
        status: 'active',
        allowedRoles: [UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN],
      },
      {
        id: 'learning-exercises',
        label: 'Práticas e questionários',
        description:
          'Synthetic reviewed experience over canonical EEVEE records',
        route: '/modules/learning-exercises/',
        healthPath: '/modules/learning-exercises/api/healthz',
        status: 'active',
        allowedRoles: [UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN],
      },
    ]),
    CHEMISTRY_CREDENTIAL: credential,
    LEARNING_EXERCISES_CREDENTIAL: learningCredential,
    PLATFORM_MODULE_SESSION_SECRET_CHEMISTRY_LAB: moduleKey,
    PLATFORM_MODULE_SESSION_SECRET_LEARNING_EXERCISES: moduleKey,
    PLATFORM_MODULE_SESSION_TTL_SECONDS: '300',
  };
  const config = { get: jest.fn((key: string) => configValues[key]) };
  const context = {
    getUser: () => actor,
    set: jest.fn((key: string, value: any) => {
      if (key === 'user') actor = value;
    }),
  };
  const classes = new Map([
    [101, { id: 101, teacherId: 9, activityModules: ['eevee','ninetails','chemistry-lab','espeon','learning-exercises'] }],
    [202, { id: 202, teacherId: 20, activityModules: ['eevee','ninetails','chemistry-lab','espeon','learning-exercises'] }],
  ]);
  const enrollments = new Set(['23:101']);
  const access = new ClassAccessService(
    {
      findOne: jest.fn(async ({ where }) => classes.get(where.id) ?? null),
    } as any,
    {
      findOne: jest.fn(async ({ where }) =>
        enrollments.has(`${where.userId}:${where.classId}`) ? { id: 1 } : null,
      ),
    } as any,
    {} as any,
    {} as any,
    context as any,
  );
  const assignment: any = {
    id: 11,
    classId: 101,
    title: 'Programming',
    description: 'Public source exercise',
    workerType: 'javascript_default',
    maxAttempts: 3,
    allowedExperiences: ['eevee', 'ninetails'],
    executionMode: 'batch',
    startDate: null,
    dueDate: null,
    boilerplateContent: 'console.log(42)',
    answerKey: privateMarker,
    detectionEvidence: privateMarker,
    assignmentTemplates: [{ content: privateMarker }],
  };
  const assignmentData = [
    assignment,
    {
      ...assignment,
      id: 12,
      title: 'Legacy runtime',
      workerType: 'java_default',
      allowedExperiences: ['eevee', 'ninetails'],
    },
    { ...assignment, id: 13, classId: 202 },
  ];
  const native: any[] = [
    {
      id: 21,
      classId: 101,
      title: 'SQL practice',
      description: 'SQL',
      kind: 'practice',
      published: true,
      practice: {
        lab: 'sql',
        setupSql: 'CREATE TABLE sample(id int);',
        tasks: [
          {
            id: 'sql-1',
            prompt: 'Select rows',
            starter: 'SELECT 1',
            staffEvidence: privateMarker,
          },
        ],
        staffEvidence: privateMarker,
      },
    },
    {
      id: 22,
      classId: 101,
      title: 'Number bases',
      description: 'Bases',
      kind: 'practice',
      published: true,
      practice: {
        lab: 'architecture',
        tasks: [
          {
            id: 'base-1',
            prompt: 'Convert 10',
            tool: 'number-base',
            inputBase: 10,
            expectedValue: '1010',
            staffEvidence: privateMarker,
          },
        ],
      },
    },
    {
      id: 23,
      classId: 101,
      title: 'Quiz',
      description: 'Choices',
      kind: 'quiz',
      published: true,
      maxAttempts: 2,
      feedbackReleased: false,
      questions: [
        {
          id: 'q1',
          prompt: 'Choose',
          correctChoiceId: 'a',
          staffEvidence: privateMarker,
          choices: [
            { id: 'a', text: 'A', correct: true },
            { id: 'b', text: 'B', correct: false },
          ],
        },
      ],
    },
  ];
  const assignments = {
    findAssignmentsByClass: jest.fn(async (id: number) =>
      assignmentData.filter((a) => a.classId === id),
    ),
    findOne: jest.fn(async (id: number) => {
      const row = assignmentData.find((a) => a.id === id);
      if (!row) throw new NotFoundException();
      return row;
    }),
  };
  const learning = {
    list: jest.fn(async (id: number) => native.filter((a) => a.classId === id)),
    get: jest.fn(async (id: number) => {
      const row = native.find((a) => a.id === id);
      if (!row) throw new NotFoundException();
      return row;
    }),
  };
  const assignmentRows = {
    find: jest.fn(async ({ where }) =>
      assignmentData.filter((a) => a.classId === where.classId),
    ),
    findOne: jest.fn(
      async ({ where }) =>
        assignmentData.find((a) => a.id === where.id) ?? null,
    ),
  };
  const attempts = { find: jest.fn().mockResolvedValue([]) };
  const binding: any = {
    id: bindingId,
    providerId: 'chemistry-lab',
    externalId: 'molecule-7',
    classId: 101,
    title: 'Water',
    description: 'Synthetic experiment',
    capabilities: ['chemistry.molecule/v1'],
    allowedExperiences: ['molecule-viewer'],
    published: true,
    startAt: null,
    dueAt: null,
    staffEvidence: privateMarker,
  };
  const progress = new Map<string, { state: string }>();
  const experienceBindings: Array<{
    providerId: string;
    activityId: string;
    experienceId: string;
    classId: number;
    sourceKey: string;
  }> = [];
  const quizAttempts: Array<{
    id: number;
    activityId: number;
    userId: number;
    attempt: number;
    score: number;
  }> = [];
  const manager = {
    query: jest.fn(async (sql: string, params: any[]) => {
      const key = JSON.stringify(params.slice(0, 3));
      if (sql.startsWith('INSERT INTO activity_progress')) {
        if (progress.has(key)) return [];
        progress.set(key, { state: params[3] });
        return [{ state: params[3] }];
      }
      if (sql.startsWith('SELECT state FROM activity_progress'))
        return progress.has(key) ? [progress.get(key)] : [];
      throw Error('Unexpected synthetic transaction query');
    }),
  };
  const db = {
    query: jest.fn(async (sql: string, params: any[]) => {
      if (sql.includes('FROM activity_experience_binding')) {
        if (sql.startsWith('SELECT "activityId","experienceId"'))
          return experienceBindings
            .filter(
              (row) =>
                row.providerId === 'learning' && row.classId === params[0],
            )
            .map((row) => ({
              activityId: row.activityId,
              experienceId: row.experienceId,
            }));
        if (sql.startsWith('SELECT "experienceId"'))
          return experienceBindings
            .filter(
              (row) =>
                row.providerId === 'learning' &&
                row.activityId === params[0] &&
                row.classId === params[1],
            )
            .map((row) => ({ experienceId: row.experienceId }));
        throw Error('Unexpected synthetic experience-binding query: ' + sql);
      }
      if (sql.includes('FROM learning_quiz_attempt')) {
        const latest = new Map<number, { activityId: number; score: number }>();
        for (const row of [...quizAttempts].sort(
          (a, b) => b.attempt - a.attempt || b.id - a.id,
        )) {
          if (
            params[0].includes(row.activityId) &&
            row.userId === params[1] &&
            !latest.has(row.activityId)
          )
            latest.set(row.activityId, {
              activityId: row.activityId,
              score: row.score,
            });
        }
        return [...latest.values()];
      }
      if (sql.startsWith('SELECT DISTINCT c.id'))
        return [...classes.values()]
          .filter(
            (c) =>
              actor.role === UserRole.ADMIN ||
              (actor.role === UserRole.TEACHER &&
                c.teacherId === actor.userId) ||
              (actor.role === UserRole.STUDENT &&
                enrollments.has(`${actor.userId}:${c.id}`)),
          )
          .map((c) => ({ id: c.id }));
      if (sql.startsWith('SELECT b.*'))
        return external &&
          params[0] === binding.classId &&
          params[2] === binding.providerId
          ? [binding]
          : [];
      if (sql.startsWith('SELECT * FROM activity_binding'))
        return external &&
          params[0] === binding.id &&
          params[1] === binding.providerId &&
          params[2] === binding.classId
          ? [binding]
          : [];
      if (sql.startsWith('SELECT "classId"'))
        return external &&
          params[0] === binding.id &&
          params[1] === binding.providerId
          ? [{ classId: binding.classId }]
          : [];
      if (sql.startsWith('SELECT "externalId" FROM module_activity_binding'))
        return [];
      throw Error('Unexpected synthetic query: ' + sql);
    }),
    transaction: jest.fn(async (run) => run(manager)),
  };
  const sessions = new ModuleSessionService(config as any, new JwtService());
  const service = new ActivityService(
    config as any,
    db as any,
    access,
    context as any,
    assignments as any,
    learning as any,
    sessions,
    assignmentRows as any,
    attempts as any,
  );
  return {
    service,
    configValues,
    context,
    db,
    manager,
    progress,
    quizAttempts,
    experienceBindings,
    assignment,
    assignmentData,
    assignments,
    assignmentRows,
    learning,
    native,
    attempts,
    binding,
    sessions,
    enrollments,
    setActor: (value: any) => {
      actor = value;
    },
  };
}

describe('ActivityService unified synthetic boundary', () => {
  afterEach(() => jest.restoreAllMocks());

  it('keeps reviewed closed exercise views reachable for feedback while other launch policies remain closed',async()=>{
    const f=fixture();
    f.native.find(a=>a.id===23).dueDate=new Date('2020-01-01T00:00:00Z');
    const summary=(await f.service.catalog('101')).find(a=>a.reference.activityId==='23')!;
    expect(summary.availability.state).toBe('closed');
    expect(summary.actions.find(a=>a.id==='learning-exercises')?.disabled).toBe(false);
    expect((await f.service.launch('learning','23','101','learning-exercises')).href).toBe('/modules/learning-exercises/activity/23?classId=101');
    const manifests=JSON.parse(f.configValues.ACTIVITY_EXPERIENCES_JSON);manifests[0].allowClosedView=false;
    f.service.experienceManifests[0].allowClosedView=false;
    await expect(f.service.launch('learning','23','101','learning-exercises')).rejects.toThrow();
  });

  it('catalogs existing programming, SQL, base practice and quiz activities through one class-authorized registry', async () => {
    const f = fixture();
    const catalog = await f.service.catalog('101');
    expect(
      catalog.map((a) => `${a.reference.providerId}:${a.reference.activityId}`),
    ).toEqual([
      'assignments:11',
      'assignments:12',
      'learning:21',
      'learning:22',
      'learning:23',
    ]);
    expect(
      catalog.find((a) => a.reference.activityId === '21')?.assessment.mode,
    ).toBe('practice');
    expect(
      catalog.find((a) => a.reference.activityId === '22')?.assessment.mode,
    ).toBe('practice');
    expect(
      catalog.find((a) => a.reference.activityId === '23')?.assessment.mode,
    ).toBe('graded');
    expect(JSON.stringify(catalog)).not.toContain(privateMarker);
    expect(catalog[0].capabilities).toEqual(
      expect.arrayContaining([
        'eevee.assignment/v1',
        'programming.source/v1',
        'worker.javascript-default/v1',
        'runtime.node/v1',
      ]),
    );
    expect(catalog[0].actions.map((a) => a.id)).toEqual(
      expect.arrayContaining(['eevee', 'interview']),
    );
    for (const activity of catalog.filter(
      (a) => a.reference.providerId === 'learning',
    )) {
      expect(activity.actions.map((a) => a.id)).toEqual(['learning-exercises']);
      expect(activity.permittedExperiences).toEqual(['learning-exercises']);
    }
    expect((await f.service.catalog()).every((a) => a.classId === '101')).toBe(
      true,
    );
  });

  it('shows only the latest own quiz progress and hides its grade until feedback is released', async () => {
    const f = fixture();
    f.quizAttempts.push(
      { id: 1, activityId: 23, userId: 23, attempt: 1, score: 0.4 },
      { id: 2, activityId: 23, userId: 23, attempt: 2, score: 0.75 },
      { id: 3, activityId: 23, userId: 24, attempt: 9, score: 0.99 },
      { id: 4, activityId: 999, userId: 23, attempt: 9, score: 1 },
    );
    const summary = async () =>
      (await f.service.catalog('101')).find(
        (a) =>
          a.reference.providerId === 'learning' &&
          a.reference.activityId === '23',
      )!;
    expect((await summary()).progress).toEqual({
      state: 'submitted',
      score: null,
    });
    const query = f.db.query.mock.calls.find(([sql]) =>
      sql.includes('FROM learning_quiz_attempt'),
    )!;
    expect(query[0]).toContain('"userId"=$2');
    expect(query[0]).toContain('attempt DESC,id DESC');
    expect(query[1]).toEqual([[23], 23]);
    f.native.find((a) => a.id === 23).feedbackReleased = true;
    expect((await summary()).progress).toEqual({
      state: 'completed',
      score: 0.75,
    });
    f.setActor({
      userId: 24,
      email: 'other-student@example.test',
      role: UserRole.STUDENT,
    });
    f.enrollments.add('24:101');
    expect((await summary()).progress).toEqual({
      state: 'completed',
      score: 0.99,
    });
    f.setActor({
      userId: 25,
      email: 'no-attempt@example.test',
      role: UserRole.STUDENT,
    });
    f.enrollments.add('25:101');
    expect((await summary()).progress).toEqual({
      state: 'not-started',
      score: null,
    });
  });

  it('does not offer Ninetails for external source providers without a native assignment capability', async () => {
    const f = fixture();
    const activity: any = {
      schemaVersion: 1,
      reference: { providerId: 'external-code', activityId: 'task-1' },
      classId: '101',
      title: 'External task',
      description: 'Synthetic external source',
      capabilities: ['programming.source/v1', 'runtime.node/v1'],
      permittedExperiences: ['ninetails'],
      availability: { state: 'available', startAt: null, dueAt: null },
      assessment: { mode: 'practice', maxAttempts: 0 },
      progress: { state: 'not-started', score: null },
      actions: [],
    };
    f.service.registry.registerProvider({
      id: 'external-code',
      list: async () => [activity],
      context: async () => ({
        activity,
        content: {
          schema: 'programming.source/v1',
          data: { id: 'task-1', title: 'External task' },
        },
      }),
    });
    const row = (await f.service.catalog('101')).find(
      (a) => a.reference.providerId === 'external-code',
    )!;
    expect(row.actions.map((a) => a.id)).not.toContain('ninetails');
    await expect(
      f.service.context('external-code', 'task-1', '101', 'ninetails'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps a Ninetails project out of the EEVEE launch and exposes only public source fields', async () => {
    const f = fixture(); f.assignment.activityModuleId = 'ninetails';
    const value = await f.service.context('assignments', '11', '101', 'ninetails');
    expect(value.activity.reference).toEqual({providerId:'assignments', activityId:'11'});
    expect(value.activity.permittedExperiences).toEqual(['ninetails']);
    expect(value.activity.actions.map(a=>a.id)).toEqual(['ninetails']);
    await expect(f.service.context('assignments','11','101','eevee')).rejects.toBeInstanceOf(NotFoundException);
    expect((await f.service.launch('assignments','11','101','ninetails')).href).toBe('/ninetails/assignment/11');
    expect(value.content.data.boilerplate).toBe('console.log(42)');
    expect(JSON.stringify(value)).not.toContain(privateMarker);
  });

  it('requires the teacher-selected experience and an enabled compatible runtime independently', async () => {
    const f = fixture();
    f.assignment.allowedExperiences = ['eevee'];
    const actions = (await f.service.catalog('101'))[0].actions.map(
      (a) => a.id,
    );
    expect(actions).toEqual(expect.arrayContaining(['eevee', 'interview']));
    expect(actions).not.toContain('ninetails');
    await expect(
      f.service.context('assignments', '11', '101', 'ninetails'),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.assignment.activityModuleId = 'ninetails';
    f.configValues.PLATFORM_MODULES_ENABLED = '';
    await expect(
      f.service.context('assignments', '11', '101', 'ninetails'),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.configValues.PLATFORM_MODULES_ENABLED = 'ninetails';
    await expect(
      f.service.context('assignments', '12', '101', 'ninetails'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      (await f.service.catalog('101', 'ninetails')).map(
        (a) => a.reference.activityId,
      ),
    ).toEqual(['11']);
  });

  it('denies unavailable launch while retaining a readable activity and disabled action', async () => {
    const f = fixture();
    f.assignment.activityModuleId = 'ninetails';
    f.assignment.dueDate = '2000-01-01T00:00:00Z';
    const context = await f.service.context(
      'assignments',
      '11',
      '101',
      'ninetails',
    );
    expect(context.activity.availability.state).toBe('closed');
    expect(context.activity.actions.every((a) => a.disabled)).toBe(true);
    await expect(
      f.service.launch('assignments', '11', '101', 'ninetails'),
    ).rejects.toThrow();
  });

  it('uses actual class enrollment and teacher ownership for read and manage, including current enrollment revocation', async () => {
    const f = fixture();
    await expect(
      f.service.context('assignments', '11', '101'),
    ).resolves.toBeDefined();
    await expect(
      f.service.context('assignments', '11', '101', undefined, true),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      f.service.context('assignments', '13', '101'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(f.service.catalog('202')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    f.setActor({
      userId: 20,
      email: 'foreign-teacher@example.test',
      role: UserRole.TEACHER,
    });
    await expect(
      f.service.context('assignments', '11', '101'),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.setActor({
      userId: 9,
      email: 'teacher@example.test',
      role: UserRole.TEACHER,
    });
    await expect(
      f.service.context('assignments', '11', '101', undefined, true),
    ).resolves.toBeDefined();
    f.setActor({
      userId: 23,
      email: 'student@example.test',
      role: UserRole.STUDENT,
    });
    f.enrollments.clear();
    await expect(
      f.service.context('assignments', '11', '101'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects malformed native/class IDs instead of coercing booleans, arrays, hex or exponent notation', async () => {
    const f = fixture();
    for (const id of [
      true,
      [101],
      '0x65',
      '1.01e2',
      ' 101 ',
      '101.0',
      0,
      -1,
      NaN,
    ])
      await expect(f.service.scope(id)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    for (const id of ['0xB', '1.1e1', ' 11 ', '11.0'])
      await expect(
        f.service.context('assignments', id, '101'),
      ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.assignmentRows.find).not.toHaveBeenCalled();
  });

  it('projects nested quiz/practice public fields without copying solutions, staff evidence or correct-choice flags', async () => {
    const f = fixture();
    const sql = await f.service.context('learning', '21', '101'),
      base = await f.service.context('learning', '22', '101'),
      quiz = await f.service.context('learning', '23', '101');
    expect((sql.content.data.practice as any).lab).toBe('sql');
    expect((base.content.data.practice as any).tasks[0].tool).toBe(
      'number-base',
    );
    expect((quiz.content.data.questions as any)[0].choices).toEqual([
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ]);
    for (const value of [sql, base, quiz])
      expect(JSON.stringify(value)).not.toContain(privateMarker);
    expect(JSON.stringify(quiz)).not.toContain('correctChoiceId');
    expect(JSON.stringify(quiz)).not.toContain('"correct"');
  });

  it('returns only the current actor attempt fields even when a repository returns extra internal columns', async () => {
    const f = fixture();
    f.attempts.find.mockResolvedValue([
      {
        id: 71,
        status: 'completed',
        score: 1,
        isAcceptable: true,
        report: 'Public report',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        sourceSnapshotId: 'a'.repeat(64),
        userId: 99,
        receivedWork: privateMarker,
        detectionEvidence: privateMarker,
        refinedReport: privateMarker,
      },
    ]);
    const rows = await f.service.history('assignments', '11', '101');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(privateMarker);
    expect(rows[0]).not.toHaveProperty('userId');
    expect(f.attempts.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignmentId: 11, userId: 23 },
        take: 20,
        select: expect.objectContaining({
          report: true,
          sourceSnapshotId: true,
        }),
      }),
    );
  });

  it('supports a third reviewed schema/provider/experience with no native service/controller branch', async () => {
    const f = fixture({ external: true });
    const outbound = jest.spyOn(global, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            content: {
              experiment: 'Water',
              steps: [{ title: 'Balance', staffEvidence: privateMarker }],
              staffEvidence: privateMarker,
            },
          }),
          { status: 200 },
        ),
    );
    const catalog = await f.service.catalog('101');
    const third = catalog.find(
      (a) => a.reference.providerId === 'chemistry-lab',
    );
    expect(third?.actions.map((a) => a.id)).toEqual(
      expect.arrayContaining(['molecule-viewer']),
    );
    const value = await f.service.context(
      'chemistry-lab',
      bindingId,
      '101',
      'molecule-viewer',
    );
    expect(value.content).toEqual({
      schema: 'chemistry.molecule/v1',
      data: { experiment: 'Water', steps: [{ title: 'Balance' }] },
    });
    expect(
      (await f.service.launch(
        'chemistry-lab',
        bindingId,
        '101',
        'molecule-viewer',
      )).href,
    ).toBe(`/modules/chemistry-lab/activity/${bindingId}?classId=101`);
    expect(outbound).toHaveBeenCalledWith(
      'https://chemistry.example.test/api/activities/molecule-7/context',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-EEVEE-Module-Credential': credential,
          'X-EEVEE-Module-Assertion': expect.any(String),
        }),
        redirect: 'error',
      }),
    );
    expect(JSON.stringify(value)).not.toContain(credential);
    expect(JSON.stringify(value)).not.toContain(privateMarker);
  });

  it('reloads the integration user and current role instead of trusting an asserted admin role', async () => {
    const f = fixture({ external: true });
    const assertion = f.sessions.issue('chemistry-lab', {
      userId: 23,
      email: 'stale@example.test',
      role: UserRole.ADMIN,
    }).token;
    const headers: Record<string, string> = {
      'X-EEVEE-Integration-Module': 'chemistry-lab',
      'X-EEVEE-Module-Credential': credential,
      'X-EEVEE-Module-Assertion': assertion,
    };
    const users = {
      findOne: jest.fn(async () => ({
        id: 23,
        email: 'current@example.test',
        role: UserRole.STUDENT,
      })),
    };
    await f.service.integrationActor(
      { header: (key: string) => headers[key] },
      users,
    );
    expect(users.findOne).toHaveBeenCalledWith(23);
    expect(f.context.getUser()).toEqual({
      userId: 23,
      email: 'current@example.test',
      role: UserRole.STUDENT,
    });
    await expect(f.service.scope('101', true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    users.findOne.mockResolvedValue(null as any);
    await expect(
      f.service.integrationActor(
        { header: (key: string) => headers[key] },
        users,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires both the server workload credential and audience-bound assertion before loading any user', async () => {
    const f = fixture({ external: true }),
      users = { findOne: jest.fn() };
    const assertion = f.sessions.issue('chemistry-lab', {
      userId: 23,
      email: 'a@example.test',
      role: UserRole.STUDENT,
    }).token;
    for (const headers of [
      {},
      {
        'X-EEVEE-Integration-Module': 'chemistry-lab',
        'X-EEVEE-Module-Assertion': assertion,
      },
      {
        'X-EEVEE-Integration-Module': 'chemistry-lab',
        'X-EEVEE-Module-Credential': credential,
        'X-EEVEE-Module-Assertion': 'forged',
      },
    ])
      await expect(
        f.service.integrationActor(
          { header: (key: string) => headers[key] },
          users,
        ),
      ).rejects.toThrow();
    expect(users.findOne).not.toHaveBeenCalled();
  });

  it('idempotently records practice progress without grades, attempts or duplicate operations', async () => {
    const f = fixture({ external: true });
    jest
      .spyOn(global, 'fetch')
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ content: { experiment: 'Water', steps: [] } }),
            { status: 200 },
          ),
      );
    const body = {
      reference: { providerId: 'chemistry-lab', activityId: bindingId },
      classId: '101',
      operationId,
      state: 'completed',
    };
    await expect(
      f.service.recordProgress('chemistry-lab', 'molecule-viewer', body),
    ).resolves.toEqual({ accepted: true });
    await expect(
      f.service.recordProgress('chemistry-lab', 'molecule-viewer', body),
    ).resolves.toEqual({ accepted: true });
    expect(f.progress.size).toBe(1);
    expect([...f.progress.values()]).toEqual([{ state: 'completed' }]);
    expect(f.attempts.find).not.toHaveBeenCalled();
    await expect(
      f.service.recordProgress('chemistry-lab', 'molecule-viewer', {
        ...body,
        state: 'failed',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect([...f.progress.values()]).toEqual([{ state: 'completed' }]);
  });

  it('rejects browser-supplied grades, actor/credential fields and malformed operation IDs before persistence', async () => {
    const f = fixture({ external: true });
    const body = {
      reference: { providerId: 'chemistry-lab', activityId: bindingId },
      classId: '101',
      operationId,
      state: 'completed',
    };
    for (const patch of [
      { score: 1 },
      { grade: 100 },
      { credential },
      { userId: 1 },
      { role: 'admin' },
      { operationId: '550e840_-e29b-41d4-a716-446655440001' },
      { operationId: '-'.repeat(36) },
    ])
      await expect(
        f.service.recordProgress('chemistry-lab', 'molecule-viewer', {
          ...body,
          ...patch,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.transaction).not.toHaveBeenCalled();
    expect(f.progress.size).toBe(0);
  });
});

describe('Reviewed experience-only extraction', () => {
  afterEach(() => jest.restoreAllMocks());

  it('renders existing canonical practice and quiz IDs in the reviewed module without an external provider manifest or fetch', async () => {
    const f = fixture();
    const outbound = jest.spyOn(global, 'fetch');
    const original = JSON.stringify(f.native);
    expect(f.service.manifests).toEqual([]);
    expect(f.service.registry.providerIds()).toEqual([
      'assignments',
      'learning',
    ]);
    expect(f.service.experiences('learning')).toEqual([
      {
        id: 'learning-exercises',
        label: learningExperience.label,
        enabled: true,
        authoringHref: '/modules/learning-exercises/',
      },
    ]);
    for (const id of ['21', '22', '23']) {
      const value = await f.service.context(
        'learning',
        id,
        '101',
        'learning-exercises',
      );
      expect(value.activity.reference).toEqual({
        providerId: 'learning',
        activityId: id,
      });
      expect(value.activity.classId).toBe('101');
      expect(value.activity.actions).toEqual([
        expect.objectContaining({
          id: 'learning-exercises',
          label: learningExperience.label,
          href: `/api/v1/platform/activities/learning/${id}/launch/learning-exercises`,
          disabled: false,
        }),
      ]);
      expect(
        (await f.service.launch('learning', id, '101', 'learning-exercises')).href,
      ).toBe(`/modules/learning-exercises/activity/${id}?classId=101`);
      expect(JSON.stringify(value)).not.toContain(privateMarker);
      await expect(
        f.service.context('learning', id, '101', 'eevee'),
      ).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(
      (await f.service.catalog('101', 'learning-exercises')).map(
        (row) => row.reference.activityId,
      ),
    ).toEqual(['21', '22', '23']);
    expect(JSON.stringify(f.native)).toBe(original);
    expect(outbound).not.toHaveBeenCalled();
  });

  it('keeps canonical records readable but offers no host fallback or launch when the extracted module is disabled', async () => {
    const f = fixture({ enabled: 'ninetails,chemistry-lab' });
    const rows = (await f.service.catalog('101')).filter(
      (row) => row.reference.providerId === 'learning',
    );
    expect(rows.map((row) => row.reference.activityId)).toEqual([
      '21',
      '22',
      '23',
    ]);
    expect(rows.every((row) => row.actions.length === 0)).toBe(true);
    expect(
      (await f.service.context('learning', '21', '101')).activity.actions,
    ).toEqual([]);
    await expect(
      f.service.launch('learning', '21', '101', 'learning-exercises'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await f.service.catalog('101', 'learning-exercises')).toEqual([]);
    expect(f.service.experiences('learning')).toEqual([
      expect.objectContaining({ id: 'learning-exercises', enabled: false }),
    ]);
  });

  it('requires a reviewed experience manifest even if the standalone module itself is enabled', async () => {
    const f = fixture({ renderers: [] });
    expect(
      (await f.service.catalog('101'))
        .filter((row) => row.reference.providerId === 'learning')
        .every((row) => row.actions.length === 0),
    ).toBe(true);
    expect(f.service.experiences('learning')).toEqual([]);
    await expect(
      f.service.launch('learning', '21', '101', 'learning-exercises'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('looks up binding permissions by canonical provider, activity and class instead of accepting foreign-class mappings', async () => {
    const f = fixture();
    f.experienceBindings.push(
      {
        providerId: 'learning',
        activityId: '21',
        experienceId: 'other-reviewed-renderer',
        classId: 101,
        sourceKey: 'sql:v1',
      },
      {
        providerId: 'learning',
        activityId: '22',
        experienceId: 'other-reviewed-renderer',
        classId: 202,
        sourceKey: 'bases:v1',
      },
      {
        providerId: 'assignments',
        activityId: '23',
        experienceId: 'other-reviewed-renderer',
        classId: 101,
        sourceKey: 'quiz:v1',
      },
    );
    const catalog = (await f.service.catalog('101')).filter(
      (row) => row.reference.providerId === 'learning',
    );
    expect(
      catalog.find((row) => row.reference.activityId === '21')?.actions,
    ).toEqual([]);
    expect(
      catalog
        .find((row) => row.reference.activityId === '22')
        ?.actions.map((action) => action.id),
    ).toEqual(['learning-exercises']);
    expect(
      catalog
        .find((row) => row.reference.activityId === '23')
        ?.actions.map((action) => action.id),
    ).toEqual(['learning-exercises']);
    await expect(
      f.service.context('learning', '21', '101', 'learning-exercises'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      (await f.service.context('learning', '22', '101', 'learning-exercises'))
        .activity.reference.activityId,
    ).toBe('22');
    const lookups = f.db.query.mock.calls.filter(([sql]) =>
      sql.includes('FROM activity_experience_binding'),
    );
    for (const [sql] of lookups) {
      expect(sql).toContain('"providerId"=\'learning\'');
      expect(sql).toContain('"classId"=$');
    }
    expect(
      lookups.some(
        ([sql, params]) =>
          sql.startsWith('SELECT "activityId","experienceId"') &&
          JSON.stringify(params) === '[101]',
      ),
    ).toBe(true);
    expect(
      lookups.some(
        ([sql, params]) =>
          sql.startsWith('SELECT "experienceId"') &&
          JSON.stringify(params) === '["22",101]',
      ),
    ).toBe(true);
  });

  it('retains enrollment, canonical class and teacher-ownership guards for the extracted experience', async () => {
    const f = fixture();
    await expect(
      f.service.context('learning', '21', '202', 'learning-exercises'),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.setActor({
      userId: 20,
      email: 'foreign-teacher@example.test',
      role: UserRole.TEACHER,
    });
    await expect(
      f.service.context('learning', '21', '101', 'learning-exercises', true),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.setActor({
      userId: 9,
      email: 'owner@example.test',
      role: UserRole.TEACHER,
    });
    const managed = await f.service.context(
      'learning',
      '21',
      '101',
      'learning-exercises',
      true,
    );
    expect(managed.activity.actions).toContainEqual(
      expect.objectContaining({
        id: 'manage',
        href: '/modules/learning-exercises/activities/21/edit?classId=101',
      }),
    );
    f.setActor({
      userId: 1,
      email: 'admin@example.test',
      role: UserRole.ADMIN,
    });
    await expect(
      f.service.context('learning', '21', '202', 'learning-exercises'),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.setActor({
      userId: 23,
      email: 'student@example.test',
      role: UserRole.STUDENT,
    });
    f.enrollments.clear();
    await expect(
      f.service.context('learning', '21', '101', 'learning-exercises'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('authenticates an experience-only workload and reloads its principal without inventing a provider', async () => {
    const f = fixture();
    const assertion = f.sessions.issue('learning-exercises', {
      userId: 23,
      email: 'old@example.test',
      role: UserRole.ADMIN,
    }).token;
    const headers: Record<string, string> = {
      'X-EEVEE-Integration-Module': 'learning-exercises',
      'X-EEVEE-Module-Credential': learningCredential,
      'X-EEVEE-Module-Assertion': assertion,
    };
    const users = {
      findOne: jest.fn(async () => ({
        id: 23,
        email: 'current@example.test',
        role: UserRole.STUDENT,
      })),
    };
    const module = await f.service.integrationActor(
      { header: (key: string) => headers[key] },
      users,
    );
    expect(module).toMatchObject({
      moduleId: 'learning-exercises',
      experienceId: 'learning-exercises',
      providerIds: ['learning'],
      authoringProviderIds: ['learning'],
    });
    expect(f.service.manifests).toEqual([]);
    expect(f.context.getUser()).toEqual({
      userId: 23,
      email: 'current@example.test',
      role: UserRole.STUDENT,
    });
    expect(users.findOne).toHaveBeenCalledTimes(1);
    await expect(f.service.scope('101', true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    headers['X-EEVEE-Module-Credential'] = credential;
    await expect(
      f.service.integrationActor(
        { header: (key: string) => headers[key] },
        users,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.findOne).toHaveBeenCalledTimes(1);
    headers['X-EEVEE-Module-Credential'] = learningCredential;
    headers['X-EEVEE-Module-Assertion'] = f.sessions.issue('chemistry-lab', {
      userId: 23,
      email: 'current@example.test',
      role: UserRole.STUDENT,
    }).token;
    await expect(
      f.service.integrationActor(
        { header: (key: string) => headers[key] },
        users,
      ),
    ).rejects.toThrow();
    expect(users.findOne).toHaveBeenCalledTimes(1);
    headers['X-EEVEE-Module-Assertion'] = assertion;
    f.configValues.PLATFORM_MODULES_ENABLED = 'ninetails,chemistry-lab';
    await expect(
      f.service.integrationActor(
        { header: (key: string) => headers[key] },
        users,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.findOne).toHaveBeenCalledTimes(1);
  });
});

describe('Assignment experience metadata', () => {
  it('offers only compatible registered experiences for the current worker profile', () => {
    const { service } = fixture({ external: true });
    expect(
      service
        .experiences('assignments', 'node_default')
        .map((value) => value.id),
    ).toEqual(['eevee', 'ninetails']);
    expect(
      service
        .experiences('assignments', 'node_default_postgresql')
        .map((value) => value.id),
    ).toEqual(['eevee']);
    expect(
      service.experiences('assignments', 'node_react').map((value) => value.id),
    ).toEqual(['eevee', 'ninetails']);
  });
  it('never offers a disabled or unrelated module experience for assignment configuration', () => {
    const { service } = fixture({ external: true, enabled: 'chemistry-lab' });
    expect(
      service
        .experiences('assignments', 'python_default')
        .map((value) => value.id),
    ).toEqual(['eevee']);
    expect(() =>
      service.experiences('unknown-provider', 'node_default'),
    ).toThrow(BadRequestException);
  });
});
