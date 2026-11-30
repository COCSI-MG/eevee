import {
  LEARNING_MODULE_ASSERTION_HEADER,
  LEARNING_MODULE_CREDENTIAL_HEADER,
  LEARNING_MODULE_IDEMPOTENCY_HEADER,
  LEARNING_MODULE_INTEGRATION_VERSION,
  isLearningModuleId,
  type LearningModuleActivityContextV1,
  type LearningModuleAttemptResultV1,
  type LearningModuleCatalogEntryV1,
  type LearningModuleClient,
  type LearningModuleClientOptions,
  type LearningModuleQuizAnswerV1,
} from './contracts';

function trustedEndpoint(
  endpoint: string,
  allowInsecureHttpForCluster: boolean,
): URL {
  const url = new URL(endpoint);
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Learning module integration endpoint is invalid');
  }
  const clusterLocal =
    url.hostname.endsWith('.svc') ||
    url.hostname.endsWith('.svc.cluster.local');
  if (
    url.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '::1'].includes(url.hostname) &&
    !(allowInsecureHttpForCluster && clusterLocal)
  ) {
    throw new Error('Learning module integration endpoint must use HTTPS');
  }
  return url;
}

function pathFor(base: URL, path: string): URL {
  const normalizedBase = base.toString().replace(/\/$/, '');
  return new URL(`${normalizedBase}/${path.replace(/^\//, '')}`);
}

/**
 * Server-side client for the EEVEE Learning Module Integration API. Credentials
 * come from trusted workload configuration; user assertions are supplied only
 * by the module backend after its scoped browser session has been verified.
 */
export function createLearningModuleClient({
  endpoint,
  moduleId,
  credential,
  allowInsecureHttpForCluster = false,
  fetch: fetchPort = globalThis.fetch,
}: LearningModuleClientOptions): LearningModuleClient {
  const base = trustedEndpoint(endpoint, allowInsecureHttpForCluster);
  if (!isLearningModuleId(moduleId)) {
    throw new Error('Learning module identifier is invalid');
  }
  if (!credential || credential.length < 32) {
    throw new Error('A module workload credential is required');
  }
  if (!fetchPort) throw new Error('A fetch implementation is required');

  async function request<T>(
    path: string,
    userAssertion: string,
    init: RequestInit = {},
  ): Promise<T> {
    if (!userAssertion) throw new Error('A user module assertion is required');
    const response = await fetchPort(pathFor(base, path), {
      ...init,
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        [LEARNING_MODULE_CREDENTIAL_HEADER]: credential,
        [LEARNING_MODULE_ASSERTION_HEADER]: userAssertion,
        'X-EEVEE-Learning-Module': moduleId,
        ...(init.headers ?? {}),
      },
    });
    const body = (await response.json()) as T | { message?: string };
    if (!response.ok) {
      throw new Error(
        typeof body === 'object' && body && 'message' in body && body.message
          ? body.message
          : 'Learning module integration request was rejected',
      );
    }
    return body as T;
  }

  return {
    listCatalog: (userAssertion) =>
      request<LearningModuleCatalogEntryV1[]>(
        `module-integration/${LEARNING_MODULE_INTEGRATION_VERSION}/catalog`,
        userAssertion,
      ),
    getContext: (externalActivityId, userAssertion) =>
      request<LearningModuleActivityContextV1>(
        `module-integration/${LEARNING_MODULE_INTEGRATION_VERSION}/activities/${encodeURIComponent(externalActivityId)}/context`,
        userAssertion,
      ),
    submitAttempt: (
      externalActivityId,
      userAssertion,
      answers,
      idempotencyKey,
    ) =>
      request<LearningModuleAttemptResultV1>(
        `module-integration/${LEARNING_MODULE_INTEGRATION_VERSION}/activities/${encodeURIComponent(externalActivityId)}/attempts`,
        userAssertion,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            [LEARNING_MODULE_IDEMPOTENCY_HEADER]: idempotencyKey,
          },
          body: JSON.stringify({ answers }),
        },
      ),
  };
}
