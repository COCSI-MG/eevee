export const LEARNING_MODULE_INTEGRATION_VERSION = 'v1';
export const LEARNING_MODULE_CREDENTIAL_HEADER = 'X-EEVEE-Module-Credential';
export const LEARNING_MODULE_ASSERTION_HEADER = 'X-EEVEE-Module-Assertion';
export const LEARNING_MODULE_IDEMPOTENCY_HEADER = 'Idempotency-Key';

export const LEARNING_MODULE_IDS = [
  'sql-practice',
  'architecture-forms',
] as const;

export type LearningModuleId = (typeof LEARNING_MODULE_IDS)[number];
export type LearningModuleActivityKind = 'practice' | 'quiz';
export type LearningModuleCatalogStatus = 'draft' | 'published' | 'retired';

export interface LearningModuleCatalogEntryV1 {
  externalActivityId: string;
  revision: number;
  status: LearningModuleCatalogStatus;
  kind: LearningModuleActivityKind;
  title: string;
  effectiveAt: string;
}

export interface LearningModuleActivityContextV1 extends LearningModuleCatalogEntryV1 {
  description: string;
  startDate: string | null;
  dueDate: string | null;
  maxAttempts: number;
  feedbackReleased: boolean;
  content: unknown;
}

export interface LearningModuleQuizAnswerV1 {
  questionId: string;
  choiceId: string;
}

export interface LearningModuleAttemptResultV1 {
  id: string;
  attempt: number;
  createdAt: string;
  score: number | null;
}

export interface LearningModuleClientOptions {
  endpoint: string;
  moduleId: LearningModuleId;
  credential: string;
  /** Explicitly permits a cluster-internal HTTP endpoint such as a `.svc` DNS name. */
  allowInsecureHttpForCluster?: boolean;
  fetch?: typeof fetch;
}

export interface LearningModuleClient {
  listCatalog(userAssertion: string): Promise<LearningModuleCatalogEntryV1[]>;
  getContext(
    externalActivityId: string,
    userAssertion: string,
  ): Promise<LearningModuleActivityContextV1>;
  submitAttempt(
    externalActivityId: string,
    userAssertion: string,
    answers: readonly LearningModuleQuizAnswerV1[],
    idempotencyKey: string,
  ): Promise<LearningModuleAttemptResultV1>;
}

export function isLearningModuleId(value: unknown): value is LearningModuleId {
  return (
    typeof value === 'string' &&
    (LEARNING_MODULE_IDS as readonly string[]).includes(value)
  );
}

export function isExternalActivityId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
  );
}
