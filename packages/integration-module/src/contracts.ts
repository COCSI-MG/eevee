export const INTEGRATION_MODULE_INTEGRATION_VERSION = 'v1';
export const INTEGRATION_MODULE_CREDENTIAL_HEADER = 'X-EEVEE-Module-Credential';
export const INTEGRATION_MODULE_ASSERTION_HEADER = 'X-EEVEE-Module-Assertion';
export const INTEGRATION_MODULE_IDEMPOTENCY_HEADER = 'Idempotency-Key';

export const INTEGRATION_MODULE_IDS = [
  'sql-practice',
  'architecture-forms',
  'terraform-ansible-practice',
] as const;

export type IntegrationModuleId = (typeof INTEGRATION_MODULE_IDS)[number];
export type IntegrationModuleActivityKind = 'practice' | 'quiz';
export type IntegrationModuleCatalogStatus = 'draft' | 'published' | 'retired';

export interface IntegrationModuleCatalogEntryV1 {
  externalActivityId: string;
  revision: number;
  status: IntegrationModuleCatalogStatus;
  kind: IntegrationModuleActivityKind;
  title: string;
  effectiveAt: string;
}

export interface IntegrationModuleActivityContextV1 extends IntegrationModuleCatalogEntryV1 {
  description: string;
  startDate: string | null;
  dueDate: string | null;
  maxAttempts: number;
  feedbackReleased: boolean;
  content: unknown;
}

export interface IntegrationModuleQuizAnswerV1 {
  questionId: string;
  choiceId: string;
}

export interface IntegrationModulePracticeResultV1 {
  score: number;
  passes: number;
  fails: number;
  report: string;
  // formato definido pelo módulo; host só armazena e repassa.
  resources?: unknown;
}

export type IntegrationModuleAttemptPayloadV1 =
  | { kind: 'quiz'; answers: readonly IntegrationModuleQuizAnswerV1[] }
  | ({ kind: 'practice' } & IntegrationModulePracticeResultV1);

export interface IntegrationModuleAttemptResultV1 {
  id: string;
  attempt: number;
  createdAt: string;
  score: number | null;
}

export interface IntegrationModuleClientOptions {
  endpoint: string;
  moduleId: IntegrationModuleId;
  credential: string;
  /** Explicitly permits a cluster-internal HTTP endpoint such as a `.svc` DNS name. */
  allowInsecureHttpForCluster?: boolean;
  fetch?: typeof fetch;
}

export interface IntegrationModuleClient {
  listCatalog(userAssertion: string): Promise<IntegrationModuleCatalogEntryV1[]>;
  getContext(
    externalActivityId: string,
    userAssertion: string,
  ): Promise<IntegrationModuleActivityContextV1>;
  submitAttempt(
    externalActivityId: string,
    userAssertion: string,
    payload: IntegrationModuleAttemptPayloadV1,
    idempotencyKey: string,
  ): Promise<IntegrationModuleAttemptResultV1>;
}

export function isIntegrationModuleId(value: unknown): value is IntegrationModuleId {
  return (
    typeof value === 'string' &&
    (INTEGRATION_MODULE_IDS as readonly string[]).includes(value)
  );
}

export function isExternalActivityId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
  );
}
