import { randomUUID } from 'node:crypto';
import {
  CLIENT_REQUEST_TIMEOUT_MS,
  LOOPBACK_HOSTNAMES,
  PROTOCOL,
  REQUEST_LIFETIME_MS,
} from './constants';
import { createStatusError, throwStatusError } from './errors';
import { isSameScope, principalFor } from './scope';
import { sign } from './signing';
import type {
  ApplicationPrincipal,
  ClientOptions,
  ExecutionClient,
  ExecutionCommand,
  ExecutionInput,
  ExecutionRecord,
} from './types';
import { assertIdentifier, assertSubject, normalizeUuid } from './validation';

function isTrustedEndpoint(url: URL): boolean {
  if (url.username || url.password || url.search || url.hash) return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && LOOPBACK_HOSTNAMES.includes(url.hostname);
}

/** Deep copy through JSON, dropping anything JSON cannot represent. */
function jsonCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Application-side client. Identity (application/realm/key) comes only from
 * trusted configuration; callers can never override it per request.
 * The endpoint must be HTTPS, or plain HTTP on a loopback address.
 */
export function createClient({
  application,
  realm,
  key,
  endpoint,
  fetch: fetchPort = globalThis.fetch,
  now = Date.now,
}: ClientOptions): ExecutionClient {
  assertIdentifier(application);
  assertSubject(realm);
  const url = new URL(endpoint);
  if (!isTrustedEndpoint(url)) {
    throwStatusError(
      503,
      'Execution endpoint must be trusted HTTPS or local loopback',
    );
  }

  async function submit(command: any): Promise<ExecutionRecord> {
    let response: Response;
    try {
      response = await fetchPort(url.toString(), {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sign(command, key)),
        signal: AbortSignal.timeout(CLIENT_REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw createStatusError(
        'Execution request outcome unknown; inspect the execution identifier before retrying',
        { status: 503, executionId: command.executionId, cause: error },
      );
    }
    const data: any = await response.json();
    if (!response.ok) {
      throw createStatusError(
        data.error ?? 'Execution gateway rejected request',
        { status: response.status, executionId: command.executionId },
      );
    }
    if (
      !isSameScope(data, command) ||
      data.executionId !== command.executionId
    ) {
      throwStatusError(403, 'Mismatched execution response scope');
    }
    return data;
  }

  function prepare(
    operation: string,
    principal: ApplicationPrincipal,
    {
      module,
      resource,
      executionId = randomUUID(),
      workerType,
      workerData,
      artifacts = [],
    }: ExecutionInput,
  ): ExecutionCommand {
    const actor = principalFor(principal, application, realm);
    const issuedAt = now();
    const command: ExecutionCommand = {
      protocol: PROTOCOL,
      application,
      realm,
      subject: actor.subject,
      module: assertIdentifier(module),
      resource: assertSubject(resource),
      executionId: normalizeUuid(executionId),
      requestId: randomUUID(),
      operation,
      issuedAt,
      expiresAt: issuedAt + REQUEST_LIFETIME_MS,
    };
    if (operation === 'execute') {
      Object.assign(command, {
        workerType,
        workerData: jsonCopy(workerData),
        artifacts: jsonCopy(artifacts),
      });
    }
    return command;
  }

  return {
    execute: async (principal, input) =>
      submit(prepare('execute', principal, input)),
    read: async (principal, input) => submit(prepare('read', principal, input)),
    cancel: async (principal, input) =>
      submit(prepare('cancel', principal, input)),
    prepare,
    submit,
  };
}
