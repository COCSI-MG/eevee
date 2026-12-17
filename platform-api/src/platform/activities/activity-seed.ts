import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

/** The caller supplies its transaction manager after validating class authority. */
export interface ActivitySeedManager {
  query(statement: string, parameters?: any[]): Promise<any>;
}
export interface LearningSeedDefinition {
  kind: 'practice' | 'quiz';
  title: string;
  description: string;
  classId?: number;
  published?: boolean;
  startDate?: string | Date | null;
  dueDate?: string | Date | null;
  maxAttempts?: number;
  feedbackReleased?: boolean;
  practice?: unknown;
  questions?: unknown;
}
export interface LearningSeedItem {
  sourceKey: string;
  definition: LearningSeedDefinition;
  existingActivityId?: string | number;
}
export interface LearningSeedResult {
  sourceKey: string;
  activityId: string | null;
  action: 'create' | 'link' | 'keep';
  title: string;
  kind: 'practice' | 'quiz';
}
interface ActivityRow {
  id: number;
  classId: number;
  title: string;
  kind: 'practice' | 'quiz';
}
function positive(value: unknown): number {
  if (
    !['number', 'string'].includes(typeof value) ||
    !/^[1-9][0-9]*$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) > 2147483647
  )
    throw new BadRequestException(
      'Identificador de atividade ou turma inválido.',
    );
  return Number(value);
}
function validate(items: LearningSeedItem[], classId: number) {
  if (!Array.isArray(items) || items.length > 200)
    throw new BadRequestException('Catálogo de atividades inválido.');
  const keys = new Set<string>();
  for (const item of items) {
    if (
      !item ||
      typeof item.sourceKey !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(item.sourceKey) ||
      keys.has(item.sourceKey)
    )
      throw new BadRequestException(
        'Identificador de origem inválido ou repetido.',
      );
    keys.add(item.sourceKey);
    if (item.existingActivityId !== undefined)
      positive(item.existingActivityId);
    const definition = item.definition;
    if (
      !definition ||
      !['practice', 'quiz'].includes(definition.kind) ||
      typeof definition.title !== 'string' ||
      !definition.title.trim() ||
      definition.title.length > 160 ||
      typeof definition.description !== 'string' ||
      definition.description.length > 10000 ||
      (definition.classId !== undefined && definition.classId !== classId) ||
      (definition.maxAttempts !== undefined &&
        (!Number.isInteger(definition.maxAttempts) ||
          definition.maxAttempts < 1 ||
          definition.maxAttempts > 20))
    )
      throw new BadRequestException(
        'Definição de atividade ou turma inválida.',
      );
    for (const value of [definition.startDate, definition.dueDate])
      if (value != null && !Number.isFinite(new Date(value).getTime()))
        throw new BadRequestException('Período de atividade inválido.');
    if (
      definition.startDate &&
      definition.dueDate &&
      new Date(definition.startDate) > new Date(definition.dueDate)
    )
      throw new BadRequestException('Período de atividade inválido.');
  }
}

/**
 * Adds immutable source mappings; never updates canonical activities or attempts.
 * Apply mode MUST run inside the caller's transaction. A per-class advisory lock
 * serializes seeding across experiences as they can reuse the same canonical row.
 * Preview performs SELECTs only and returns no private practice/quiz definitions.
 */
export async function seedLearningActivities({
  manager,
  actor,
  experienceId,
  classId,
  activities,
  preview = false,
}: {
  manager: ActivitySeedManager;
  actor: { userId: number; role: string };
  experienceId: string;
  classId: number;
  activities: LearningSeedItem[];
  preview?: boolean;
}): Promise<LearningSeedResult[]> {
  if (
    !actor ||
    !Number.isSafeInteger(actor.userId) ||
    actor.userId < 1 ||
    !['professor', 'admin'].includes(actor.role)
  )
    throw new ForbiddenException();
  if (
    typeof classId !== 'number' ||
    positive(classId) !== classId ||
    typeof experienceId !== 'string' ||
    !/^[a-z][a-z0-9-]{0,63}$/.test(experienceId) ||
    typeof preview !== 'boolean'
  )
    throw new BadRequestException('Experiência ou turma inválida.');
  validate(activities, classId);
  if (!preview)
    await manager.query('SELECT pg_advisory_xact_lock($1, $2)', [
      1163087955,
      classId,
    ]);
  const result: LearningSeedResult[] = [];
  const selected = new Set<string>();
  const proposed = new Set<string>();
  for (const { sourceKey, definition, existingActivityId } of activities) {
    const mappings = await manager.query(
      `SELECT "providerId", "activityId", "classId" FROM activity_experience_binding
       WHERE "experienceId"=$1 AND "classId"=$2 AND "sourceKey"=$3`,
      [experienceId, classId, sourceKey],
    );
    if (mappings.length > 1) throw new ConflictException('Origem ambígua.');
    const mapping = mappings[0];
    let row: ActivityRow | undefined;
    if (mapping) {
      if (mapping.providerId !== 'learning' || mapping.classId !== classId)
        throw new ConflictException('Vínculo de atividade inválido.');
      let id: number;
      try {
        id = positive(mapping.activityId);
      } catch {
        throw new ConflictException('Vínculo de atividade inválido.');
      }
      row = (
        await manager.query(
          `SELECT id, "classId", title, kind FROM learning_activity WHERE id=$1`,
          [id],
        )
      )[0];
      if (!row || row.classId !== classId)
        throw new ConflictException('Vínculo de atividade inválido.');
    } else if (existingActivityId !== undefined) {
      row = (
        await manager.query(
          `SELECT id, "classId", title, kind FROM learning_activity WHERE id=$1`,
          [positive(existingActivityId)],
        )
      )[0];
      if (!row || row.classId !== classId)
        throw new BadRequestException('A atividade não pertence à turma.');
    } else {
      const matches: ActivityRow[] = await manager.query(
        `SELECT id, "classId", title, kind FROM learning_activity
         WHERE "classId"=$1 AND title=$2 AND kind=$3 ORDER BY id LIMIT 2`,
        [classId, definition.title, definition.kind],
      );
      if (matches.length > 1)
        throw new ConflictException(
          'Mais de uma atividade corresponde à origem.',
        );
      row = matches[0];
    }
    if (row && row.kind !== definition.kind)
      throw new ConflictException(
        'O tipo da atividade existente não corresponde à origem.',
      );
    const titleKey = JSON.stringify([definition.title, definition.kind]);
    if (
      (row && selected.has(String(row.id))) ||
      (!row && proposed.has(titleKey))
    )
      throw new ConflictException(
        'Uma atividade não pode ter duas origens nesta experiência.',
      );
    const action = mapping ? 'keep' : row ? 'link' : 'create';
    if (row) {
      const prior = await manager.query(
        `SELECT "classId", "sourceKey" FROM activity_experience_binding
         WHERE "providerId"='learning' AND "activityId"=$1 AND "experienceId"=$2`,
        [String(row.id), experienceId],
      );
      if (
        prior.some(
          (value: any) =>
            value.classId !== classId || value.sourceKey !== sourceKey,
        )
      )
        throw new ConflictException(
          'A atividade já possui outra origem nesta experiência.',
        );
    } else {
      proposed.add(titleKey);
      if (!preview)
        row = (
          await manager.query(
            `INSERT INTO learning_activity
             ("classId",kind,title,description,published,"startDate","dueDate","maxAttempts","feedbackReleased",practice,questions)
             VALUES ($1,$2,$3,$4,false,$5,$6,$7,false,$8::jsonb,$9::jsonb)
             RETURNING id, "classId", title, kind`,
            [
              classId,
              definition.kind,
              definition.title,
              definition.description,
              definition.startDate ?? null,
              definition.dueDate ?? null,
              definition.maxAttempts ?? 1,
              definition.practice == null
                ? null
                : JSON.stringify(definition.practice),
              definition.questions == null
                ? null
                : JSON.stringify(definition.questions),
            ],
          )
        )[0];
    }
    if (row) selected.add(String(row.id));
    if (!preview && !mapping) {
      if (!row)
        throw new ConflictException('Não foi possível criar a atividade.');
      await manager.query(
        `INSERT INTO activity_experience_binding
         ("providerId","activityId","experienceId","classId","sourceKey")
         VALUES ('learning',$1,$2,$3,$4)`,
        [String(row.id), experienceId, classId, sourceKey],
      );
    }
    result.push({
      sourceKey,
      activityId: row ? String(row.id) : null,
      action,
      title: row?.title ?? definition.title,
      kind: row?.kind ?? definition.kind,
    });
  }
  return result;
}
