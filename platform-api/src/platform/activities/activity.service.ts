import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import {
  ActivityRegistry,
  ActivitySummaryV1,
  ActivityContextV1,
  ActivityScope,
  PublicContentSchema,
  createPublicContentProjector,
  activityIdentifier,
  activityReference,
  projectActivitySummary,
  projectActivityContext,
  safeActivityHref,
} from '@cocsi-mg/eevee-integration-module';
import { AssignmentService } from 'src/assignment/assignment.service';
import { Assignment } from 'src/assignment/entities/assignment.entity';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { LearningActivityService } from 'src/learning-activity/learning-activity.service';
import { ClassAccessService } from 'src/auth/class-access.service';
import { RequestContextService } from 'src/request-context/request-context.service';
import { ModuleSessionService } from '../modules/module-session.service';
import { findEnabledPlatformModule, platformModuleCookiePath } from '../modules/module-registry';
import { ACTIVITY_CONTENT_PROJECTORS } from './activity-content';
import { validateProviderEndpoint } from './provider-endpoint';
import { canonicalWorkerType } from 'src/worker/enum/worker-type.enum';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LearningActivityDto } from 'src/learning-activity/dto/learning-activity.dto';
import {
  validateActivity,
  canonicalJson,
} from 'src/learning-activity/learning-activity.policy';
import { seedLearningActivities } from './activity-seed';
import { classActivityModules, assertClassActivityModule } from '../modules/class-activity-modules';
import { platformModuleDefinitions } from '../modules/module-registry';
export type ExperienceManifest = {
  id: string;
  moduleId: string;
  label: string;
  credentialEnv: string;
  providerIds: string[];
  authoringProviderIds?: string[];
  defaultForProviders?: string[];
  allowClosedView?: boolean;
  routePrefix: string;
  routeTemplate: string;
  capabilitiesAny: string[][];
};
type Manifest = {
  id: string;
  moduleId: string;
  endpoint: string;
  credentialEnv: string;
  schema: string;
  publicContentSchema?: PublicContentSchema;
  experience: {
    id: string;
    label: string;
    routePrefix: string;
    routeTemplate: string;
    capabilities: string[];
  };
};
const positive = (value: unknown) => {
  if (
    typeof value !== 'number' &&
    (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value))
  )
    throw new BadRequestException('Referência de atividade inválida.');
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1)
    throw new BadRequestException('Referência de atividade inválida.');
  return n;
};
const iso = (value: any) => (value ? new Date(value).toISOString() : null);
const state = (
  start: any,
  due: any,
  published = true,
  suspended = false,
): ActivitySummaryV1['availability']['state'] =>
  !published
    ? 'draft'
    : suspended
      ? 'suspended'
      : start && new Date(start) > new Date()
        ? 'upcoming'
        : due && new Date(due) < new Date()
          ? 'closed'
          : 'available';
const runtime = (worker: string) =>
  worker === 'python_default'
    ? 'python'
    : ['node_default', 'javascript_default'].includes(worker)
      ? 'node'
      : canonicalWorkerType(worker) === 'node_reactjs_cypress'
        ? 'react'
        : null;

@Injectable()
export class ActivityService {
  private readonly projectors = new Map(ACTIVITY_CONTENT_PROJECTORS);
  readonly registry = new ActivityRegistry(this.projectors);
  readonly manifests: Manifest[];
  readonly experienceManifests: ExperienceManifest[];
  constructor(
    private readonly config: ConfigService,
    private readonly db: DataSource,
    private readonly access: ClassAccessService,
    private readonly request: RequestContextService,
    private readonly assignments: AssignmentService,
    private readonly learning: LearningActivityService,
    private readonly sessions: ModuleSessionService,
    @InjectRepository(Assignment)
    private readonly assignmentRows: Repository<Assignment>,
    @InjectRepository(Attempt)
    private readonly attemptRows: Repository<Attempt>,
  ) {
    this.registry.registerProvider({
      id: 'assignments',
      list: (scope) => this.assignmentCatalog(scope),
      context: (scope, id) => this.assignmentContext(scope, id),
    });
    this.registry.registerProvider({
      id: 'learning',
      list: (scope) => this.learningCatalog(scope),
      context: (scope, id) => this.learningContext(scope, id),
    });
    this.registry.registerExperience({
      id: 'eevee',
      label: 'Abrir atividade',
      routePrefix: '/',
      supports: (a) => a.reference.providerId === 'assignments',
      launch: (c) =>
        c.activity.reference.providerId === 'assignments'
          ? `/assignment/${c.activity.reference.activityId}/workspace`
          : `/classes/${c.activity.classId}/learning/${c.activity.reference.activityId}`,
    });
    // Existing native setups keep their launch path. A registered manifest
    // supplies the same experience through the normal integration pipeline.
    const hasRegisteredNinetails = JSON.parse(
      this.config.get<string>('ACTIVITY_EXPERIENCES_JSON') || '[]',
    ).some((entry: ExperienceManifest) => entry.id === 'ninetails');
    if (!hasRegisteredNinetails) this.registry.registerExperience({
      id: 'ninetails',
      label: 'Abrir no Ninetails',
      routePrefix: '/ninetails/',
      supports: (a) =>
        this.enabled('ninetails') &&
        a.capabilities.includes('eevee.assignment/v1') &&
        a.capabilities.includes('programming.source/v1') &&
        a.capabilities.some((c) =>
          ['runtime.node/v1', 'runtime.python/v1', 'runtime.react/v1'].includes(
            c,
          ),
        ),
      launch: (c) => `/ninetails/assignment/${c.activity.reference.activityId}`,
    });
    try {
      this.manifests = JSON.parse(
        this.config.get<string>('ACTIVITY_PROVIDERS_JSON') || '[]',
      );
      if (!Array.isArray(this.manifests) || this.manifests.length > 16)
        throw new Error();
    } catch {
      throw new Error('Invalid ACTIVITY_PROVIDERS_JSON');
    }
    for (const m of this.manifests) {
      activityIdentifier(m.id);
      activityIdentifier(m.moduleId);
      activityIdentifier(m.experience.id);
      if (
        !/^[A-Z][A-Z0-9_]{0,100}$/.test(m.credentialEnv) ||
        !/^[a-z][a-z0-9.-]*\/v[1-9][0-9]*$/.test(m.schema)
      )
        throw new Error('Invalid activity provider manifest');
      if (!this.projectors.has(m.schema)) {
        if (!m.publicContentSchema)
          throw new Error('Missing reviewed public content schema');
        this.projectors.set(
          m.schema,
          createPublicContentProjector(m.publicContentSchema),
        );
      }
      validateProviderEndpoint(m.endpoint, this.config);
      safeActivityHref(m.experience.routePrefix);
      this.registry.registerProvider({
        id: m.id,
        list: (scope) => this.externalCatalog(m, scope),
        context: (scope, id) => this.externalContext(m, scope, id),
      });
      this.registry.registerExperience({
        id: m.experience.id,
        label: m.experience.label,
        routePrefix: m.experience.routePrefix,
        supports: (a) =>
          this.enabled(m.moduleId) &&
          m.experience.capabilities.every((c) => a.capabilities.includes(c)),
        launch: (c) =>
          m.experience.routeTemplate
            .replaceAll(
              '{providerId}',
              encodeURIComponent(c.activity.reference.providerId),
            )
            .replaceAll(
              '{activityId}',
              encodeURIComponent(c.activity.reference.activityId),
            )
            .replaceAll('{classId}', encodeURIComponent(c.activity.classId)),
      });
    }
    try {
      this.experienceManifests = JSON.parse(
        this.config.get<string>('ACTIVITY_EXPERIENCES_JSON') || '[]',
      );
      if (
        !Array.isArray(this.experienceManifests) ||
        this.experienceManifests.length > 16
      )
        throw new Error();
      for (const m of this.experienceManifests) {
        activityIdentifier(m.id);
        activityIdentifier(m.moduleId);
        if (
          !/^[A-Z][A-Z0-9_]{0,100}$/.test(m.credentialEnv) ||
          !Array.isArray(m.providerIds) ||
          !m.providerIds.length ||
          m.providerIds.some(
            (id) => !this.registry.providerIds().includes(id),
          ) ||
          !Array.isArray(m.capabilitiesAny) ||
          !m.capabilitiesAny.length ||
          m.capabilitiesAny.some(
            (c) =>
              !Array.isArray(c) ||
              !c.length ||
              c.some((v) => typeof v !== 'string'),
          ) ||
          [
            ...(m.authoringProviderIds || []),
            ...(m.defaultForProviders || []),
          ].some((id) => !m.providerIds.includes(id)) ||
          typeof m.routeTemplate !== 'string' ||
          !m.routeTemplate.startsWith(m.routePrefix) ||
          m.routePrefix !== platformModuleCookiePath(m.moduleId) ||
          this.manifests.some((p) => p.moduleId === m.moduleId)
        )
          throw new Error();
        safeActivityHref(m.routePrefix);
        this.registry.registerExperience({
          id: m.id,
          label: m.label,
          routePrefix: m.routePrefix,
          supports: (a) =>
            this.enabled(m.moduleId) &&
            m.providerIds.includes(a.reference.providerId) &&
            m.capabilitiesAny.some((cs) =>
              cs.every((c) => a.capabilities.includes(c)),
            ),
          launch: (c) =>
            m.routeTemplate
              .replaceAll(
                '{providerId}',
                encodeURIComponent(c.activity.reference.providerId),
              )
              .replaceAll(
                '{activityId}',
                encodeURIComponent(
                  (c.activity as any).moduleActivityExternalId ??
                    c.activity.reference.activityId,
                ),
              )
              .replaceAll('{classId}', encodeURIComponent(c.activity.classId)),
        });
      }
      if (
        new Set(this.experienceManifests.map((m) => m.moduleId)).size !==
        this.experienceManifests.length
      )
        throw new Error();
    } catch {
      throw new Error('Invalid ACTIVITY_EXPERIENCES_JSON');
    }
  }
  private enabled(id: string) {
    return !!findEnabledPlatformModule(
      id,
      this.config.get<string>('PLATFORM_MODULES_ENABLED'),
      this.config.get<string>('PLATFORM_MODULE_DEFINITIONS_JSON'),
    );
  }
  private experienceModule(id: string) {
    return this.experienceManifests.find(m => m.id === id)?.moduleId ?? this.manifests.find(m => m.experience.id === id)?.moduleId ?? id;
  }
  async activityTypes(classId?: unknown) {
    const actor = this.request.getUser();
    if (!actor || actor.role === 'aluno') throw new ForbiddenException();
    const selected = classId ? (await this.scope(classId, true)).moduleIds : undefined;
    const suffix = classId ? '?classId=' + positive(classId) : '';
    return [
      { id: 'eevee', label: 'EEVEE', description: 'Programação no editor EEVEE, com os workers e templates existentes.', icon: 'code', taskType: 'project', enabled: true, createHref: '/admin/assignments/create?type=eevee' + (classId ? '&classId=' + positive(classId) : '') },
      ...platformModuleDefinitions(this.config.get('PLATFORM_MODULE_DEFINITIONS_JSON')).filter(m => m.status === 'active').map(m => ({ id: m.id, label: m.label, description: m.description, icon: m.icon ?? 'puzzle', taskType: m.taskType, enabled: this.enabled(m.id), createHref: m.route + 'activities/new' + suffix })),
    ].filter(m => !selected || selected.includes(m.id));
  }
  private ensureExperience(id: string) {
    try {
      return this.registry.experience(id);
    } catch {
      throw new NotFoundException('Experiência indisponível.');
    }
  }
  private reference(provider: string, id: string) {
    try {
      return activityReference({ providerId: provider, activityId: id });
    } catch {
      throw new BadRequestException('Referência de atividade inválida.');
    }
  }
  async scope(classId: unknown, manage = false): Promise<ActivityScope & { moduleIds: string[] }> {
    const id = positive(classId);
    const discipline = await this.access.assertClassAccess(id, manage);
    const actor = this.request.getUser();
    if (!actor) throw new ForbiddenException();
    return { actor, classId: String(id), manage, moduleIds: classActivityModules(discipline) };
  }
  // módulo externo usa externalId, não o id interno da learning_activity.
  private async moduleActivityExternalId(
    a: ActivitySummaryV1,
  ): Promise<string | null> {
    if (a.reference.providerId !== 'learning') return null;
    const rows = await this.db.query(
      'SELECT "externalId" FROM module_activity_binding WHERE "activityId"=$1 LIMIT 1',
      [positive(a.reference.activityId)],
    );
    return rows[0]?.externalId ?? null;
  }
  private async decorate(activity: ActivitySummaryV1, moduleIds: string[]) {
    const a = projectActivitySummary(activity);
    a.permittedExperiences = a.permittedExperiences.filter(id => moduleIds.includes(this.experienceModule(id)));
    if (!a.permittedExperiences.length) a.availability.state = 'unavailable';
    const externalId = await this.moduleActivityExternalId(a);
    (a as any).moduleActivityExternalId = externalId;
    const moduleActivityId = externalId ?? a.reference.activityId;
    a.actions = [
      ...this.registry
        .actions(
          a,
          `/api/v1/platform/activities/${a.reference.providerId}/${encodeURIComponent(a.reference.activityId)}/launch`,
        )
        .map((action) => ({
          ...action,
          disabled:
            action.disabled &&
            !(
              a.availability.state === 'closed' &&
              this.experienceManifests.some(
                (m) => m.id === action.id && m.allowClosedView === true,
              )
            ),
        })),
      ...(this.request.getUser()?.role !== 'aluno' && a.permittedExperiences.length === 1
        ? [{ id: 'manage', label: 'Editar atividade', href: a.permittedExperiences[0] === 'eevee'
            ? `/admin/assignments/${a.reference.activityId}`
            : `${platformModuleCookiePath(this.experienceModule(a.permittedExperiences[0]))}activities/${encodeURIComponent(moduleActivityId)}/edit?classId=${a.classId}`, disabled: false }]
        : []),
      ...a.actions,
    ];
    return a;
  }
  async catalog(classId?: unknown, experience?: string) {
    if (experience) this.ensureExperience(experience);
    const actor = this.request.getUser();
    if (!actor) throw new ForbiddenException();
    const classes = classId
      ? [{ id: positive(classId) }]
      : await this.db.query(
          `SELECT DISTINCT c.id FROM class c LEFT JOIN user_class uc ON uc."classId"=c.id AND uc."userId"=$1 WHERE c."deletedAt" IS NULL AND ($2='admin' OR ($2='professor' AND c."teacherId"=$1) OR ($2='aluno' AND uc."userId"=$1)) ORDER BY c.id LIMIT 100`,
          [actor.userId, actor.role],
        );
    const result: ActivitySummaryV1[] = [];
    for (const cls of classes) {
      const scope = await this.scope(cls.id);
      const rows = await this.registry.catalog(scope);
      for (const row of rows) {
        const entry = await this.decorate(row, scope.moduleIds);
        if (!experience || entry.actions.some((a) => a.id === experience))
          result.push(entry);
      }
    }
    return result;
  }
  async context(
    provider: string,
    id: string,
    classId: unknown,
    experience?: string,
    manage = false,
  ) {
    const reference = this.reference(provider, id);
    if (!this.registry.providerIds().includes(reference.providerId))
      throw new NotFoundException('Atividade indisponível.');
    const scope = await this.scope(classId, manage);
    let context: ActivityContextV1;
    try {
      context = projectActivityContext(
        await this.registry.context(scope, reference),
        this.projectors,
      );
    } catch (error) {
      if (
        error instanceof TypeError &&
        this.manifests.some((manifest) => manifest.id === provider)
      )
        throw new ServiceUnavailableException(
          'Conteúdo do módulo temporariamente indisponível.',
        );
      throw error;
    }
    context.activity = await this.decorate(context.activity, scope.moduleIds);
    if (experience) {
      const exp = this.ensureExperience(experience);
      if (
        !context.activity.permittedExperiences.includes(experience) ||
        !exp.supports(context.activity)
      )
        throw new NotFoundException('Experiência indisponível.');
    }
    return context;
  }
  async launch(
    provider: string,
    id: string,
    classId: unknown,
    experience: string,
  ) {
    const context = await this.context(provider, id, classId, experience);
    const href =
      context.activity.availability.state === 'closed' &&
      this.experienceManifests.some(
        (m) => m.id === experience && m.allowClosedView === true,
      )
        ? safeActivityHref(
            this.registry.experience(experience).launch(context),
            this.registry.experience(experience).routePrefix,
          )
        : this.registry.launch(experience, context);
    // único lugar que mint o module-session cookie antes do redirect.
    const moduleId = this.experienceModule(experience);
    let moduleSession: ReturnType<ModuleSessionService['issue']> | null = null;
    if (this.enabled(moduleId)) {
      try {
        moduleSession = this.sessions.issue(moduleId, this.request.getUser());
      } catch {
        moduleSession = null;
      }
    }
    return { href, moduleSession };
  }
  async referenceClass(provider: string, id: string) {
    this.reference(provider, id);
    if (!this.registry.providerIds().includes(provider))
      throw new NotFoundException();
    if (provider === 'assignments') {
      const row = await this.assignmentRows.findOne({
        where: { id: positive(id) },
        select: { id: true, classId: true },
      });
      if (row) return row.classId;
    } else if (provider === 'learning') {
      const row = await this.learning.get(positive(id));
      if (row) return row.classId;
    } else {
      const rows = await this.db.query(
        'SELECT "classId" FROM activity_binding WHERE id=$1 AND "providerId"=$2',
        [id, provider],
      );
      if (rows[0]) return rows[0].classId;
    }
    throw new NotFoundException();
  }
  experiences(providerId?: string, workerType?: string) {
    const definitions = [
      { id: 'eevee', label: 'Editor EEVEE', enabled: true },
      {
        id: 'ninetails',
        label: 'Ninetails (terminal e depuração)',
        enabled: this.enabled('ninetails'),
      },
      ...this.experienceManifests.map((m) => ({
        id: m.id,
        label: m.label,
        enabled: this.enabled(m.moduleId),
        authoringHref: m.authoringProviderIds?.length
          ? m.routePrefix
          : undefined,
      })),
      ...this.manifests.map((m) => ({
        id: m.experience.id,
        label: m.experience.label,
        enabled: this.enabled(m.moduleId),
      })),
    ];
    if (!providerId) return definitions;
    if (providerId === 'learning')
      return definitions.filter((d) =>
        this.experienceManifests.some(
          (m) => m.id === d.id && m.providerIds.includes(providerId),
        ),
      );
    if (providerId !== 'assignments')
      throw new BadRequestException('Provedor inválido.');
    const profile = workerType
      ? runtime(canonicalWorkerType(workerType))
      : undefined;
    const candidate = {
      reference: { providerId: 'assignments', activityId: '1' },
      capabilities: [
        'eevee.assignment/v1',
        'programming.source/v1',
        ...(profile ? [`runtime.${profile}/v1`] : []),
      ],
    } as ActivitySummaryV1;
    return definitions.filter((definition) =>
      this.registry.experience(definition.id).supports(candidate),
    );
  }
  currentActor() {
    const user = this.request.getUser();
    if (!user) throw new ForbiddenException();
    return { userId: user.userId, email: user.email, role: user.role };
  }
  providers() {
    return this.manifests.map((m) => ({
      id: m.id,
      label: m.experience.label,
      enabled: this.enabled(m.moduleId),
    }));
  }
  private async assignmentCatalog(scope: ActivityScope) {
    const summaries = await this.assignments.findAssignmentsByClass(
      positive(scope.classId), true,
    );
    if (!summaries.length) return [];
    const rows = await this.assignmentRows.find({
      where: {
        id: In(summaries.map((a) => a.id)),
        classId: positive(scope.classId),
      },
      select: {
        id: true,
        workerType: true,
        maxAttempts: true,
        activityModuleId: true,
        executionMode: true,
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return summaries.map((a) => {
      const row = byId.get(a.id);
      if (!row) throw new NotFoundException();
      const r = runtime(row.workerType);
      return projectActivitySummary({
        schemaVersion: 1,
        reference: { providerId: 'assignments', activityId: String(a.id) },
        classId: scope.classId,
        title: a.title,
        description: a.description,
        capabilities: [
          'programming.source/v1',
          'eevee.assignment/v1',
          `worker.${canonicalWorkerType(row.workerType).replaceAll('_', '-')}/v1`,
          ...(r ? [`runtime.${r}/v1`] : []),
        ],
        permittedExperiences: [row.activityModuleId ?? 'eevee'],
        availability: {
          state: state(
            a.startDate,
            a.dueDate,
            true,
            a.currentUserAlertStatus?.suspended,
          ),
          startAt: iso(a.startDate),
          dueAt: iso(a.dueDate),
        },
        assessment: {
          mode: row.executionMode === 'adhoc' ? 'practice' : 'graded',
          maxAttempts: row.maxAttempts,
        },
        progress: {
          state: a.lastAttempt
            ? ['completed', 'failed'].includes(a.lastAttempt.status)
              ? a.lastAttempt.status
              : 'submitted'
            : 'not-started',
          score: a.lastAttempt?.score ?? null,
        },
        actions: (row.activityModuleId ?? 'eevee') !== 'eevee' ? [] : [
          {
            id: 'interview',
            label: 'Responder entrevista',
            href: `/assignment/${a.id}/interview`,
            disabled: !!a.currentUserAlertStatus?.suspended,
          },
          ...(a.lastAttempt
            ? [
                {
                  id: 'history',
                  label: 'Visualizar resultados',
                  href: `/assignment/${a.id}/attempts`,
                  disabled: !!a.currentUserAlertStatus?.suspended,
                },
              ]
            : []),
          ...(a.answerKeyId &&
          (a.answerKeyVisible || scope.actor.role !== 'aluno')
            ? [
                {
                  id: 'answer-key',
                  label: 'Gabarito',
                  href: `/assignment/${a.id}/workspace/answer-key`,
                  disabled: !!a.currentUserAlertStatus?.suspended,
                },
              ]
            : []),
        ],
      });
    });
  }
  private async assignmentContext(
    scope: ActivityScope,
    id: string,
  ): Promise<ActivityContextV1> {
    const a = await this.assignments.findOne(positive(id), false);
    if (a.classId !== positive(scope.classId)) throw new NotFoundException();
    const r = runtime(a.workerType);
    return {
      activity: projectActivitySummary({
        schemaVersion: 1,
        reference: { providerId: 'assignments', activityId: id },
        classId: scope.classId,
        title: a.title,
        description: a.description,
        capabilities: [
          'programming.source/v1',
          'eevee.assignment/v1',
          `worker.${canonicalWorkerType(a.workerType).replaceAll('_', '-')}/v1`,
          ...(r ? [`runtime.${r}/v1`] : []),
        ],
        permittedExperiences: [a.activityModuleId ?? 'eevee'],
        availability: {
          state: state(a.startDate, a.dueDate),
          startAt: iso(a.startDate),
          dueAt: iso(a.dueDate),
        },
        assessment: {
          mode: a.executionMode === 'adhoc' ? 'practice' : 'graded',
          maxAttempts: a.maxAttempts,
        },
        progress: { state: 'not-started', score: null },
        actions: [],
      }),
      content: {
        schema: 'programming.source/v1',
        data: {
          id: a.id,
          classId: a.classId,
          title: a.title,
          description: a.description,
          workerType: canonicalWorkerType(a.workerType),
          maxAttempts: a.maxAttempts,
          boilerplate: a.boilerplateContent ?? '',
          startDate: iso(a.startDate),
          dueDate: iso(a.dueDate),
        },
      },
    };
  }
  private learningSummary(scope: ActivityScope, a: any): ActivitySummaryV1 {
    return projectActivitySummary({
      schemaVersion: 1,
      reference: { providerId: 'learning', activityId: String(a.id) },
      classId: scope.classId,
      title: a.title,
      description: a.description,
      capabilities: [
        a.kind === 'quiz' ? 'native.quiz/v1' : 'native.practice/v1',
      ],
      permittedExperiences:
        a.experienceIds ??
        this.experienceManifests
          .filter((m) => m.defaultForProviders?.includes('learning'))
          .map((m) => m.id),
      availability: {
        state: state(a.startDate, a.dueDate, a.published),
        startAt: iso(a.startDate),
        dueAt: iso(a.dueDate),
      },
      assessment: {
        mode: a.kind === 'quiz' ? 'graded' : 'practice',
        maxAttempts: a.kind === 'quiz' ? a.maxAttempts : 0,
      },
      progress: { state: 'not-started', score: null },
      actions: [],
    });
  }
  private async learningCatalog(scope: ActivityScope) {
    const records = await this.learning.list(positive(scope.classId));
    const bindings = await this.db.query(
      'SELECT "activityId","experienceId" FROM activity_experience_binding WHERE "providerId"=\'learning\' AND "classId"=$1',
      [positive(scope.classId)],
    );
    const quizzes = records.filter((a) => a.kind === 'quiz');
    const attempts = quizzes.length
      ? await this.db.query(
          'SELECT DISTINCT ON ("activityId") "activityId",score FROM learning_quiz_attempt WHERE "activityId"=ANY($1::int[]) AND "userId"=$2 ORDER BY "activityId",attempt DESC,id DESC',
          [quizzes.map((a) => a.id), scope.actor.userId],
        )
      : [];
    const byId = new Map(attempts.map((row) => [row.activityId, row]));
    return records.map((a) => {
      const bound = bindings
        .filter((b) => b.activityId === String(a.id))
        .map((b) => b.experienceId);
      const summary = this.learningSummary(scope, {
          ...a,
          ...(bound.length ? { experienceIds: bound } : {}),
        }),
        attempt = byId.get(a.id) as any;
      if (attempt)
        summary.progress = {
          state: a.feedbackReleased ? 'completed' : 'submitted',
          score: a.feedbackReleased ? Number(attempt.score) : null,
        };
      return summary;
    });
  }
  private async learningContext(
    scope: ActivityScope,
    id: string,
  ): Promise<ActivityContextV1> {
    const a = await this.learning.get(positive(id));
    if (a.classId !== positive(scope.classId)) throw new NotFoundException();
    return {
      activity: this.learningSummary(scope, {
        ...a,
        ...(await this.learningBindings(id, scope.classId)),
      }),
      content: {
        schema: a.kind === 'quiz' ? 'native.quiz/v1' : 'native.practice/v1',
        data: a as any,
      },
    };
  }
  private async providerRequest(
    m: Manifest,
    scope: ActivityScope,
    path: string,
  ) {
    if (!this.enabled(m.moduleId))
      throw new NotFoundException('Módulo indisponível.');
    const credential = this.config.get<string>(m.credentialEnv);
    if (!credential || credential.length < 32)
      throw new ServiceUnavailableException('Integração não configurada.');
    const assertion = this.sessions.issue(m.moduleId, scope.actor as any).token;
    try {
      const response = await fetch(`${m.endpoint.replace(/\/$/, '')}/${path}`, {
        headers: {
          'X-EEVEE-Module-Credential': credential,
          'X-EEVEE-Module-Assertion': assertion,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok)
        throw new ServiceUnavailableException(
          'Atividade temporariamente indisponível.',
        );
      if (!response.body) throw new ServiceUnavailableException();
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > 1024 * 1024) {
            await reader.cancel();
            throw new ServiceUnavailableException();
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        throw new ServiceUnavailableException('Resposta inválida do módulo.');
      }
    } catch {
      throw new ServiceUnavailableException(
        'Atividade temporariamente indisponível.',
      );
    }
  }
  private async externalCatalog(m: Manifest, scope: ActivityScope) {
    const rows = await this.db.query(
      'SELECT b.*, p.state AS "progressState" FROM activity_binding b LEFT JOIN LATERAL (SELECT state FROM activity_progress WHERE "bindingId"=b.id AND "userId"=$2 ORDER BY "createdAt" DESC LIMIT 1) p ON true WHERE b."classId"=$1 AND b."providerId"=$3 AND ($4 OR (b.published AND (b."startAt" IS NULL OR b."startAt"<=now()))) ORDER BY b."createdAt",b.id LIMIT 500',
      [
        positive(scope.classId),
        scope.actor.userId,
        m.id,
        scope.manage || scope.actor.role !== 'aluno',
      ],
    );
    return rows.map((b) => this.bindingSummary(m, scope, b));
  }
  private bindingSummary(m: Manifest, scope: ActivityScope, b: any) {
    return projectActivitySummary({
      schemaVersion: 1,
      reference: { providerId: m.id, activityId: b.id },
      classId: scope.classId,
      title: b.title,
      description: b.description,
      capabilities: b.capabilities,
      permittedExperiences: b.allowedExperiences,
      availability: {
        state: this.enabled(m.moduleId)
          ? state(b.startAt, b.dueAt, b.published)
          : 'unavailable',
        startAt: iso(b.startAt),
        dueAt: iso(b.dueAt),
      },
      assessment: { mode: 'practice', maxAttempts: 0 },
      progress: { state: b.progressState ?? 'not-started', score: null },
      actions: [],
    });
  }
  private async externalContext(
    m: Manifest,
    scope: ActivityScope,
    id: string,
  ): Promise<ActivityContextV1> {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new NotFoundException();
    const rows = await this.db.query(
      'SELECT * FROM activity_binding WHERE id=$1 AND "providerId"=$2 AND "classId"=$3',
      [id, m.id, positive(scope.classId)],
    );
    const b = rows[0];
    if (
      !b ||
      (scope.actor.role === 'aluno' &&
        (!b.published || (b.startAt && new Date(b.startAt) > new Date())))
    )
      throw new NotFoundException();
    const value = await this.providerRequest(
      m,
      scope,
      `activities/${encodeURIComponent(b.externalId)}/context`,
    );
    return {
      activity: this.bindingSummary(m, scope, b),
      content: { schema: m.schema, data: value.content },
    };
  }
  async providerCatalog(provider: string, classId: unknown) {
    const scope = await this.scope(classId, true),
      m = this.manifests.find((m) => m.id === provider);
    if (!m) throw new NotFoundException();
    assertClassActivityModule({ activityModules: scope.moduleIds }, m.moduleId);
    const value = await this.providerRequest(m, scope, 'catalog');
    if (!Array.isArray(value) || value.length > 500)
      throw new ServiceUnavailableException();
    return value.map((row) => ({
      id: String(row.id),
      title: String(row.title).slice(0, 160),
      description: String(row.description ?? '').slice(0, 10000),
      capabilities: [...new Set([m.schema, ...m.experience.capabilities])],
    }));
  }
  async managedAuthoring(module: any, operation: string, body: any) {
    const actor = this.request.getUser();
    if (!actor || !['professor', 'admin'].includes(actor.role)) throw new ForbiddenException();
    const fields = { classes: [], 'check-class': ['classId'], 'binding-context': ['classId', 'id'], 'binding-save': ['classId', 'externalId', 'published', 'startAt', 'dueAt'] };
    if (!Object.prototype.hasOwnProperty.call(fields, operation) || !body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !fields[operation].includes(k))) throw new BadRequestException();
    if (operation === 'classes') return this.db.query(
      `SELECT id,name FROM class WHERE "deletedAt" IS NULL AND ($2='admin' OR "teacherId"=$1) AND "activityModules" ? $3 ORDER BY name,id`,
      [actor.userId, actor.role, module.moduleId]);
    const scope = await this.scope(body.classId, true);
    assertClassActivityModule({ activityModules: scope.moduleIds }, module.moduleId);
    if (operation === 'check-class') return { classId: positive(scope.classId) };
    const provider = this.manifests.find(m => m.moduleId === module.moduleId);
    if (!provider) throw new NotFoundException();
    if (operation === 'binding-save') {
      const result = await this.bind({ ...body, providerId: provider.id });
      return { ...result, classId: positive(scope.classId) };
    }
    const rows = await this.db.query('SELECT id,"externalId",published,"startAt","dueAt" FROM activity_binding WHERE id=$1 AND "providerId"=$2 AND "classId"=$3', [body.id, provider.id, positive(scope.classId)]);
    if (!rows.length) throw new NotFoundException();
    return rows[0];
  }
  async bind(body: any) {
    if (
      !body ||
      Object.keys(body).some(
        (k) =>
          ![
            'providerId',
            'externalId',
            'classId',
            'published',
            'startAt',
            'dueAt',
          ].includes(k),
      )
    )
      throw new BadRequestException();
    const scope = await this.scope(body.classId, true),
      m = this.manifests.find((m) => m.id === body.providerId);
    if (!m) throw new NotFoundException();
    const available = await this.providerCatalog(m.id, body.classId);
    const source = available.find((a) => a.id === String(body.externalId));
    if (!source) throw new NotFoundException();
    if (typeof body.published !== 'boolean') throw new BadRequestException();
    for (const key of ['startAt', 'dueAt'])
      if (body[key] && !Number.isFinite(Date.parse(body[key])))
        throw new BadRequestException();
    if (body.startAt && body.dueAt && new Date(body.startAt) > new Date(body.dueAt)) throw new BadRequestException();
    const id = randomUUID();
    const rows = await this.db.query(
      'INSERT INTO activity_binding (id,"providerId","externalId","classId",title,description,capabilities,published,"startAt","dueAt","allowedExperiences") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT ("providerId","externalId","classId") DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,published=EXCLUDED.published,"startAt"=EXCLUDED."startAt","dueAt"=EXCLUDED."dueAt" RETURNING id',
      [
        id,
        m.id,
        source.id,
        positive(scope.classId),
        source.title,
        source.description,
        JSON.stringify(source.capabilities),
        body.published === true,
        body.startAt ?? null,
        body.dueAt ?? null,
        JSON.stringify([m.experience.id]),
      ],
    );
    return { id: rows[0].id };
  }
  async history(
    provider: string,
    id: string,
    classId: unknown,
    experience?: string,
  ) {
    await this.context(provider, id, classId, experience);
    if (provider === 'learning') return this.learning.attempts(positive(id));
    if (provider !== 'assignments') return [];
    const actor = this.request.getUser();
    const rows = await this.attemptRows.find({
      where: { assignmentId: positive(id), userId: actor.userId },
      order: { id: 'DESC' },
      take: 20,
      select: {
        id: true,
        status: true,
        score: true,
        isAcceptable: true,
        report: true,
        createdAt: true,
        sourceSnapshotId: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      score: row.score,
      isAcceptable: row.isAcceptable,
      report: typeof row.report === 'string' ? row.report : '',
      createdAt: row.createdAt,
      sourceSnapshotId: row.sourceSnapshotId ?? null,
    }));
  }
  async integrationActor(
    request: any,
    users: { findOne(id: number): Promise<any> },
  ) {
    const moduleId = request.header('X-EEVEE-Integration-Module');
    if (
      typeof moduleId !== 'string' ||
      !/^[a-z][a-z0-9-]{0,62}$/.test(moduleId)
    )
      throw new ForbiddenException();
    const provider = this.manifests.find((m) => m.moduleId === moduleId);
    const renderer = this.experienceManifests.find(
      (m) => m.moduleId === moduleId,
    );
    const m =
      renderer ??
      (provider && {
        ...provider,
        providerIds: [provider.id],
        authoringProviderIds: [],
        experience: provider.experience,
      });
    if (!m || !this.enabled(moduleId)) throw new ForbiddenException();
    const expected = this.config.get<string>(m.credentialEnv) || '',
      given = request.header('X-EEVEE-Module-Credential') || '';
    if (
      typeof given !== 'string' ||
      expected.length < 32 ||
      Buffer.byteLength(expected) !== Buffer.byteLength(given) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(given))
    )
      throw new ForbiddenException();
    const assertion = this.sessions.verifyAssertion(
      moduleId,
      request.header('X-EEVEE-Module-Assertion') || '',
    );
    const user = await users.findOne(assertion.userId);
    if (
      !user ||
      !findEnabledPlatformModule(
        moduleId,
        this.config.get<string>('PLATFORM_MODULES_ENABLED'),
        this.config.get<string>('PLATFORM_MODULE_DEFINITIONS_JSON'),
      )?.allowedRoles.includes(user.role)
    )
      throw new ForbiddenException();
    this.request.set('user', {
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    return { ...m, experienceId: renderer?.id ?? provider!.experience.id };
  }
  private async learningBindings(id: string, classId: string) {
    const rows = await this.db.query(
      `SELECT "experienceId" FROM activity_experience_binding WHERE "providerId"='learning' AND "activityId"=$1 AND "classId"=$2`,
      [id, positive(classId)],
    );
    return rows.length
      ? { experienceIds: rows.map((r) => r.experienceId) }
      : {};
  }
  private async definition(value: any, classId: number) {
    if (
      !value ||
      typeof value !== 'object' ||
      Object.keys(value).some(
        (k) =>
          ![
            'classId',
            'kind',
            'title',
            'description',
            'published',
            'startDate',
            'dueDate',
            'maxAttempts',
            'feedbackReleased',
            'practice',
            'questions',
          ].includes(k),
      )
    )
      throw new BadRequestException();
    const dto = plainToInstance(LearningActivityDto, { ...value, classId });
    if (value.classId !== undefined && value.classId !== classId)
      throw new BadRequestException();
    if (
      (await validate(dto, { whitelist: true, forbidNonWhitelisted: true }))
        .length
    )
      throw new BadRequestException('Definição de atividade inválida.');
    validateActivity(dto);
    return dto;
  }
  async managedLearning(module: any, operation: string, body: any) {
    if (
      !module.providerIds.includes('learning') ||
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    )
      throw new ForbiddenException();
    const fields: Record<string, string[]> = {
      classes: [],
      'class-create': ['name', 'description'],
      'authoring-context': ['classId', 'activityId'],
      'authoring-save': ['classId', 'activityId', 'definition'],
      seed: ['classId', 'activities', 'preview'],
      attempts: ['classId', 'activityId', 'operationId', 'answers'],
      history: ['classId', 'activityId'],
    };
    if (
      !fields[operation] ||
      Object.keys(body).some((k) => !fields[operation].includes(k))
    )
      throw new BadRequestException();
    const actor = this.request.getUser();
    const staff = ['professor', 'admin'].includes(actor?.role);
    if (
      !['attempts', 'history'].includes(operation) &&
      (!staff || !module.authoringProviderIds?.includes('learning'))
    )
      throw new ForbiddenException();
    if (operation === 'classes')
      return this.db.query(
        `SELECT id,name,description FROM class WHERE "deletedAt" IS NULL AND ($2='admin' OR "teacherId"=$1) AND "activityModules" ? $3 ORDER BY id LIMIT 100`,
        [actor.userId, actor.role, module.moduleId],
      );
    if (operation === 'class-create') {
      if (
        typeof body.name !== 'string' ||
        !body.name.trim() ||
        body.name.length > 160 ||
        typeof body.description !== 'string' ||
        body.description.length > 10000
      )
        throw new BadRequestException();
      return this.db.transaction(async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          'activity-class:' + body.name,
        ]);
        const rows = await manager.query(
          `SELECT id,name,description,"teacherId" FROM class WHERE name=$1 AND "deletedAt" IS NULL`,
          [body.name],
        );
        if (
          rows.length > 1 ||
          (rows[0] &&
            actor.role !== 'admin' &&
            rows[0].teacherId !== actor.userId)
        )
          throw new ConflictException('Turma existente requer revisão.');
        if (rows[0])
          return {
            id: rows[0].id,
            name: rows[0].name,
            description: rows[0].description,
          };
        return (
          await manager.query(
            `INSERT INTO class (name,description,"teacherId","activityModules") VALUES ($1,$2,$3,$4) RETURNING id,name,description`,
            [body.name, body.description, actor.userId, JSON.stringify([module.moduleId])],
          )
        )[0];
      });
    }
    const scope = await this.scope(
      body.classId,
      !['attempts', 'history'].includes(operation),
    );
    assertClassActivityModule({ activityModules: scope.moduleIds }, module.moduleId);
    if (operation === 'seed') {
      if (
        !Array.isArray(body.activities) ||
        body.activities.length > 200 ||
        typeof body.preview !== 'boolean'
      )
        throw new BadRequestException();
      const activities: any[] = [];
      for (const item of body.activities) {
        if (
          !item ||
          Object.keys(item).some(
            (k) =>
              !['sourceKey', 'existingActivityId', 'definition'].includes(k),
          )
        )
          throw new BadRequestException();
        activities.push({
          ...item,
          definition: await this.definition(
            item.definition,
            positive(scope.classId),
          ),
        });
      }
      return this.db.transaction((manager) =>
        seedLearningActivities({
          manager,
          actor,
          experienceId: module.experienceId,
          classId: positive(scope.classId),
          activities,
          preview: body.preview,
        }),
      );
    }
    const id = body.activityId == null ? undefined : positive(body.activityId);
    if (id)
      await this.context(
        'learning',
        String(id),
        scope.classId,
        module.experienceId,
        scope.manage,
      );
    if (operation === 'authoring-context') {
      if (!id) throw new BadRequestException();
      return this.learning.get(id);
    }
    if (operation === 'authoring-save') {
      const dto = await this.definition(
        body.definition,
        positive(scope.classId),
      );
      return this.db.transaction(async (manager) => {
        const activity = id
          ? await this.learning.update(id, dto, manager)
          : await this.learning.create(dto, manager);
        await manager.query(
          `INSERT INTO activity_experience_binding ("providerId","activityId","experienceId","classId","sourceKey") VALUES ('learning',$1,$2,$3,$4) ON CONFLICT ("providerId","activityId","experienceId") DO NOTHING`,
          [
            String(activity.id),
            module.experienceId,
            activity.classId,
            'authored:' + activity.id,
          ],
        );
        return activity;
      });
    }
    if (!id) throw new BadRequestException();
    if (operation === 'history') return this.learning.attempts(id);
    if (
      actor.role !== 'aluno' ||
      !Array.isArray(body.answers) ||
      body.answers.length > 100 ||
      body.answers.some(
        (a) =>
          !a ||
          Object.keys(a).some((k) => !['questionId', 'choiceId'].includes(k)) ||
          typeof a.questionId !== 'string' ||
          typeof a.choiceId !== 'string',
      ) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        body.operationId,
      )
    )
      throw new BadRequestException();
    const hash = createHash('sha256')
      .update(canonicalJson(body.answers))
      .digest('hex');
    return this.db.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock($1,$2)', [
        id,
        actor.userId,
      ]);
      const prior = await manager.query(
        `SELECT "payloadHash",result FROM activity_submission_receipt WHERE "activityId"=$1 AND "userId"=$2 AND "operationId"=$3`,
        [id, actor.userId, body.operationId],
      );
      if (prior[0]) {
        if (prior[0].payloadHash !== hash) throw new ConflictException();
        return prior[0].result;
      }
      const result = await this.learning.submitWithManager(
        id,
        { answers: body.answers },
        actor,
        manager,
      );
      await manager.query(
        `INSERT INTO activity_submission_receipt ("activityId","userId","operationId","payloadHash",result) VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [id, actor.userId, body.operationId, hash, JSON.stringify(result)],
      );
      return result;
    });
  }
  async recordProgress(provider: string, experience: string, body: any) {
    if (
      !body ||
      Object.keys(body).some(
        (k) => !['reference', 'classId', 'operationId', 'state'].includes(k),
      ) ||
      body.reference?.providerId !== provider ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        body.operationId,
      ) ||
      !['in-progress', 'submitted', 'completed', 'failed'].includes(body.state)
    )
      throw new BadRequestException();
    const context = await this.context(
      provider,
      body.reference.activityId,
      body.classId,
      experience,
    );
    if (
      context.activity.assessment.mode !== 'practice' ||
      context.activity.availability.state !== 'available'
    )
      throw new ForbiddenException();
    const actor = this.request.getUser();
    await this.db.transaction(async (manager) => {
      const prior = await manager.query(
        'INSERT INTO activity_progress ("bindingId","userId","operationId",state) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING state',
        [body.reference.activityId, actor.userId, body.operationId, body.state],
      );
      if (!prior.length) {
        const rows = await manager.query(
          'SELECT state FROM activity_progress WHERE "bindingId"=$1 AND "userId"=$2 AND "operationId"=$3',
          [body.reference.activityId, actor.userId, body.operationId],
        );
        if (rows[0]?.state !== body.state)
          throw new ConflictException(
            'Operação já registrada com outro resultado.',
          );
      }
    });
    return { accepted: true };
  }
}
