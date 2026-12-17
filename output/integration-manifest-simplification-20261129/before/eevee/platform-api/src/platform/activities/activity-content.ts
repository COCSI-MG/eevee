import { ActivityContentProjector } from '@cocsi-mg/eevee-learning-module-contracts';
const record = (value: any) => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Invalid public activity content');
  return value;
};
const pick = (value: any, fields: string[]) =>
  Object.fromEntries(
    fields
      .filter((key) => value[key] !== undefined)
      .map((key) => [key, value[key]]),
  );
export const ACTIVITY_CONTENT_PROJECTORS = new Map<
  string,
  ActivityContentProjector
>([
  [
    'programming.source/v1',
    (value) =>
      pick(record(value), [
        'id',
        'classId',
        'title',
        'description',
        'workerType',
        'maxAttempts',
        'boilerplate',
        'startDate',
        'dueDate',
      ]),
  ],
  [
    'native.practice/v1',
    (value) => {
      const v = record(value),
        p = record(v.practice);
      return {
        id: v.id,
        classId: v.classId,
        kind: 'practice',
        practice: {
          lab: p.lab,
          setupSql: p.setupSql,
          tasks: (p.tasks ?? []).map((task: any) =>
            pick(record(task), [
              'id',
              'prompt',
              'starter',
              'checkSql',
              'expectedRows',
              'tool',
              'expectedValue',
              'inputBase',
            ]),
          ),
        },
      };
    },
  ],
  [
    'native.quiz/v1',
    (value) => {
      const v = record(value);
      return {
        id: v.id,
        classId: v.classId,
        kind: 'quiz',
        feedbackReleased: !!v.feedbackReleased,
        questions: (v.questions ?? []).map((question: any) => ({
          ...pick(record(question), ['id', 'prompt']),
          choices: (question.choices ?? []).map((choice: any) =>
            pick(record(choice), ['id', 'text']),
          ),
        })),
      };
    },
  ],
  [
    'espeon.sql/v1',
    (value) => {
      const v = record(value);
      if (
        !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(String(v.exerciseListId)) ||
        !Array.isArray(v.exercises) ||
        v.exercises.length > 200
      )
        throw new TypeError('Invalid SQL activity');
      return {
        exerciseListId: String(v.exerciseListId),
        exercises: v.exercises.map((exercise: any) =>
          pick(record(exercise), ['id', 'name', 'description']),
        ),
      };
    },
  ],
]);
