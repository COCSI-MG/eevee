/** Public, transport-independent activity boundary. No staff evidence belongs here. */
export const ACTIVITY_CONTRACT_VERSION = 1 as const;
export interface ActivityReference {
  providerId: string;
  activityId: string;
}
export type ActivityState =
  'available' | 'upcoming' | 'closed' | 'suspended' | 'draft' | 'unavailable';
export interface ActivitySummaryV1 {
  schemaVersion: 1;
  reference: ActivityReference;
  classId: string;
  title: string;
  description: string;
  capabilities: string[];
  permittedExperiences: string[];
  availability: {
    state: ActivityState;
    startAt: string | null;
    dueAt: string | null;
  };
  assessment: { mode: 'practice' | 'graded'; maxAttempts: number };
  progress: {
    state: 'not-started' | 'in-progress' | 'submitted' | 'completed' | 'failed';
    score: number | null;
  };
  actions: Array<{
    id: string;
    label: string;
    href: string;
    disabled: boolean;
  }>;
}
export interface ActivityContextV1 {
  activity: ActivitySummaryV1;
  content: { schema: string; data: Record<string, unknown> };
}
export interface ActivityActor {
  userId: number;
  email: string;
  role: 'aluno' | 'professor' | 'admin';
}
export interface ActivityScope {
  actor: ActivityActor;
  classId: string;
  manage: boolean;
}
export interface ActivityProvider {
  id: string;
  list(scope: ActivityScope): Promise<ActivitySummaryV1[]>;
  context(scope: ActivityScope, activityId: string): Promise<ActivityContextV1>;
}
export interface ActivityExperience {
  id: string;
  label: string;
  routePrefix: string;
  supports(activity: ActivitySummaryV1): boolean;
  launch(context: ActivityContextV1): string;
}
const identifier = /^[a-z][a-z0-9-]{0,62}$/;
export function activityIdentifier(value: unknown): string {
  if (typeof value !== 'string' || !identifier.test(value))
    throw new TypeError('Invalid activity provider/experience');
  return value;
}
export function activityReference(value: unknown): ActivityReference {
  const item = object(value);
  if (
    typeof item.activityId !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(item.activityId) ||
    item.activityId.includes('..')
  )
    throw new TypeError('Invalid activity reference');
  return {
    providerId: activityIdentifier(item.providerId),
    activityId: item.activityId,
  };
}
function object(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Invalid activity payload');
  return value as Record<string, any>;
}
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max)
    throw new TypeError('Invalid activity text');
  return value;
}
function date(value: unknown): string | null {
  if (value === null) return null;
  const result = text(value, 40);
  if (!Number.isFinite(Date.parse(result)))
    throw new TypeError('Invalid activity date');
  return new Date(result).toISOString();
}
export function safeActivityHref(value: unknown, prefix = '/'): string {
  const href = text(value, 2048);
  if (
    !href.startsWith('/') ||
    href.startsWith('//') ||
    /[\\\x00-\x20]/.test(href) ||
    /%(?:2f|5c|2e)/i.test(href)
  )
    throw new TypeError('Invalid activity route');
  const parsed = new URL(href, 'https://eevee.invalid');
  if (
    parsed.origin !== 'https://eevee.invalid' ||
    !(
      parsed.pathname === prefix.replace(/\/$/, '') ||
      parsed.pathname.startsWith(prefix.endsWith('/') ? prefix : prefix + '/')
    )
  )
    throw new TypeError('Activity route outside registered experience');
  return href;
}
/** Rebuild every nested object; excess fields never cross the public boundary. */
export function projectActivitySummary(value: unknown): ActivitySummaryV1 {
  const item = object(value);
  if (item.schemaVersion !== 1)
    throw new TypeError('Unsupported activity contract');
  const availability = object(item.availability),
    assessment = object(item.assessment),
    progress = object(item.progress);
  if (
    ![
      'available',
      'upcoming',
      'closed',
      'suspended',
      'draft',
      'unavailable',
    ].includes(availability.state)
  )
    throw new TypeError('Invalid availability');
  if (
    !['practice', 'graded'].includes(assessment.mode) ||
    !Number.isSafeInteger(assessment.maxAttempts) ||
    assessment.maxAttempts < 0 ||
    assessment.maxAttempts > 1000
  )
    throw new TypeError('Invalid assessment');
  if (
    ![
      'not-started',
      'in-progress',
      'submitted',
      'completed',
      'failed',
    ].includes(progress.state) ||
    !(
      progress.score === null ||
      (typeof progress.score === 'number' &&
        Number.isFinite(progress.score) &&
        progress.score >= 0 &&
        progress.score <= 1)
    )
  )
    throw new TypeError('Invalid progress');
  if (
    !Array.isArray(item.capabilities) ||
    item.capabilities.length > 16 ||
    !item.capabilities.every(
      (v: unknown) =>
        typeof v === 'string' && /^[a-z][a-z0-9.-]*\/v[1-9][0-9]*$/.test(v),
    )
  )
    throw new TypeError('Invalid activity capabilities');
  if (!Array.isArray(item.actions) || item.actions.length > 16)
    throw new TypeError('Invalid activity actions');
  if (
    !Array.isArray(item.permittedExperiences) ||
    item.permittedExperiences.length > 8
  )
    throw new TypeError('Invalid experience policy');
  return {
    schemaVersion: 1,
    reference: activityReference(item.reference),
    classId: text(item.classId, 128),
    title: text(item.title, 160),
    description: text(item.description, 100000),
    capabilities: [...new Set(item.capabilities as string[])],
    permittedExperiences: [
      ...new Set(item.permittedExperiences.map(activityIdentifier)),
    ] as string[],
    availability: {
      state: availability.state,
      startAt: date(availability.startAt),
      dueAt: date(availability.dueAt),
    },
    assessment: { mode: assessment.mode, maxAttempts: assessment.maxAttempts },
    progress: { state: progress.state, score: progress.score },
    actions: item.actions.map((action: unknown) => {
      const a = object(action);
      return {
        id: activityIdentifier(a.id),
        label: text(a.label, 100),
        href: safeActivityHref(a.href),
        disabled: a.disabled === true,
      };
    }),
  };
}
export type ActivityContentProjector = (
  data: unknown,
) => Record<string, unknown>;
export interface PublicContentSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'boolean';
  properties?: Record<string, PublicContentSchema>;
  items?: PublicContentSchema;
  required?: string[];
  maxLength?: number;
  maxItems?: number;
}
/** Compile reviewed metadata to a bounded allowlist projector, not executable plugins. */
export function createPublicContentProjector(
  schema: PublicContentSchema,
): ActivityContentProjector {
  let nodes = 0;
  const compile = (
    s: PublicContentSchema,
    depth: number,
  ): ((value: unknown) => any) => {
    if (
      ++nodes > 256 ||
      depth > 8 ||
      !s ||
      !['object', 'array', 'string', 'number', 'boolean'].includes(s.type)
    )
      throw new TypeError('Invalid public content schema');
    if (s.type === 'object') {
      const entries = Object.entries(s.properties ?? {});
      if (entries.length > 64) throw new TypeError('Content schema too large');
      const fields = entries.map(([key, child]) => {
        if (
          !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key) ||
          /^(?:evidence|findings|integrity|detection|providerClaims|sourceAddress|reviewerId|controlToken|secret|token|signature|answerKey|correctChoiceId)$/i.test(
            key,
          )
        )
          throw new TypeError('Private field in public content schema');
        return [key, compile(child, depth + 1)] as const;
      });
      return (value) => {
        const item = object(value),
          result: Record<string, unknown> = {};
        for (const key of s.required ?? [])
          if (!Object.hasOwn(item, key))
            throw new TypeError('Missing public content field');
        for (const [key, project] of fields)
          if (Object.hasOwn(item, key)) result[key] = project(item[key]);
        return result;
      };
    }
    if (s.type === 'array') {
      const project = compile(s.items!, depth + 1),
        limit = s.maxItems ?? 100;
      if (!Number.isSafeInteger(limit) || limit < 0 || limit > 1000)
        throw new TypeError('Invalid public array limit');
      return (value) => {
        if (!Array.isArray(value) || value.length > limit)
          throw new TypeError('Invalid public array');
        return value.map(project);
      };
    }
    if (s.type === 'string')
      return (value) => text(value, Math.min(s.maxLength ?? 10000, 100000));
    if (s.type === 'number')
      return (value) => {
        if (typeof value !== 'number' || !Number.isFinite(value))
          throw new TypeError('Invalid public number');
        return value;
      };
    return (value) => {
      if (typeof value !== 'boolean')
        throw new TypeError('Invalid public boolean');
      return value;
    };
  };
  if (schema.type !== 'object')
    throw new TypeError('Public content must be an object');
  return compile(schema, 0);
}
/** A schema must opt in its public fields; unknown provider schemas fail closed. */
export function projectActivityContext(
  value: unknown,
  projectors: ReadonlyMap<string, ActivityContentProjector>,
): ActivityContextV1 {
  const item = object(value),
    content = object(item.content);
  const schema = text(content.schema, 100),
    project = projectors.get(schema);
  if (!project) throw new TypeError('Unsupported activity content schema');
  return {
    activity: projectActivitySummary(item.activity),
    content: { schema, data: project(content.data) },
  };
}
export interface ActivityOutcomeV1 {
  schemaVersion: 1;
  reference: ActivityReference;
  operationId: string;
  state: 'in-progress' | 'submitted' | 'completed' | 'failed';
  score: number | null;
}
export function projectActivityOutcome(value: unknown): ActivityOutcomeV1 {
  const item = object(value),
    reference = activityReference(item.reference);
  if (
    item.schemaVersion !== 1 ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      item.operationId,
    ) ||
    !['in-progress', 'submitted', 'completed', 'failed'].includes(item.state) ||
    !(
      item.score === null ||
      (typeof item.score === 'number' &&
        Number.isFinite(item.score) &&
        item.score >= 0 &&
        item.score <= 1)
    )
  )
    throw new TypeError('Invalid activity outcome');
  return {
    schemaVersion: 1,
    reference,
    operationId: item.operationId,
    state: item.state,
    score: item.score,
  };
}
/** Host-owned registration: adding a provider never changes the catalog renderer. */
export class ActivityRegistry {
  constructor(
    private readonly contentProjectors: ReadonlyMap<
      string,
      ActivityContentProjector
    > = new Map(),
  ) {}
  private providers = new Map<string, ActivityProvider>();
  private experiences = new Map<string, ActivityExperience>();
  registerProvider(provider: ActivityProvider): void {
    const id = activityIdentifier(provider.id);
    if (this.providers.has(id))
      throw new TypeError('Duplicate activity provider');
    this.providers.set(id, provider);
  }
  registerExperience(experience: ActivityExperience): void {
    const id = activityIdentifier(experience.id);
    if (this.experiences.has(id))
      throw new TypeError('Duplicate activity experience');
    safeActivityHref(experience.routePrefix);
    this.experiences.set(id, experience);
  }
  provider(id: string): ActivityProvider {
    const provider = this.providers.get(activityIdentifier(id));
    if (!provider) throw new TypeError('Unknown activity provider');
    return provider;
  }
  experience(id: string): ActivityExperience {
    const experience = this.experiences.get(activityIdentifier(id));
    if (!experience) throw new TypeError('Unknown activity experience');
    return experience;
  }
  providerIds(): string[] {
    return [...this.providers.keys()];
  }
  actions(
    activity: ActivitySummaryV1,
    launchBase: string,
  ): ActivitySummaryV1['actions'] {
    return [...this.experiences.values()]
      .filter(
        (e) =>
          activity.permittedExperiences.includes(e.id) && e.supports(activity),
      )
      .map((e) => ({
        id: e.id,
        label: e.label,
        href: safeActivityHref(`${launchBase}/${encodeURIComponent(e.id)}`),
        disabled: activity.availability.state !== 'available',
      }));
  }
  async catalog(scope: ActivityScope): Promise<ActivitySummaryV1[]> {
    const results = await Promise.all(
      [...this.providers.values()].map(async (provider) => {
        const rows = await provider.list(scope);
        if (!Array.isArray(rows) || rows.length > 1000)
          throw new TypeError('Activity catalog limit exceeded');
        return rows.map((row) => {
          const activity = projectActivitySummary(row);
          if (
            activity.reference.providerId !== provider.id ||
            activity.classId !== scope.classId
          )
            throw new TypeError('Activity catalog scope mismatch');
          return activity;
        });
      }),
    );
    return results.flat();
  }
  async context(
    scope: ActivityScope,
    reference: ActivityReference,
  ): Promise<ActivityContextV1> {
    const ref = activityReference(reference),
      context = await this.provider(ref.providerId).context(
        scope,
        ref.activityId,
      );
    if (
      context.activity.reference.providerId !== ref.providerId ||
      context.activity.reference.activityId !== ref.activityId ||
      context.activity.classId !== scope.classId
    )
      throw new TypeError('Activity context scope mismatch');
    return projectActivityContext(context, this.contentProjectors);
  }
  launch(experienceId: string, context: ActivityContextV1): string {
    const experience = this.experience(experienceId);
    if (
      !context.activity.permittedExperiences.includes(experienceId) ||
      !experience.supports(context.activity) ||
      context.activity.availability.state !== 'available'
    )
      throw new TypeError('Activity experience unavailable');
    return safeActivityHref(experience.launch(context), experience.routePrefix);
  }
}
