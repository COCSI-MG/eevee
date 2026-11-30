import { canonical } from './canonical';
import {
  EXECUTION_OPERATIONS,
  PROTOCOL,
  REQUEST_LIFETIME_MS,
} from './constants';
import { throwStatusError } from './errors';
import { artifactScope } from './scope';
import type { ExecutionCommand } from './types';
import {
  SHA256_HEX_PATTERN,
  WORKER_TYPE_PATTERN,
  assertIdentifier,
  assertSubject,
  normalizeUuid,
} from './validation';

function assertRequestLifetime(issuedAt: unknown, expiresAt: unknown): void {
  if (
    !Number.isSafeInteger(issuedAt) ||
    !Number.isSafeInteger(expiresAt) ||
    (expiresAt as number) - (issuedAt as number) > REQUEST_LIFETIME_MS ||
    (expiresAt as number) <= (issuedAt as number)
  ) {
    throwStatusError(400, 'Invalid request lifetime');
  }
}

function assertExecutePayload(command: any): void {
  if (
    typeof command.workerType !== 'string' ||
    !WORKER_TYPE_PATTERN.test(command.workerType)
  ) {
    throwStatusError(400, 'Invalid worker type');
  }
  if (
    !command.workerData ||
    Array.isArray(command.workerData) ||
    typeof command.workerData !== 'object'
  ) {
    throwStatusError(400, 'Invalid worker payload');
  }
  if (!Array.isArray(command.artifacts)) {
    throwStatusError(400, 'Invalid artifacts');
  }
  const expectedScope = artifactScope(
    command.application,
    command.realm,
    command.subject,
    command.resource,
    command.module,
  );
  for (const artifact of command.artifacts) {
    if (
      !artifact ||
      artifact.scope !== expectedScope ||
      !SHA256_HEX_PATTERN.test(artifact.digest) ||
      !Number.isSafeInteger(artifact.size) ||
      artifact.size < 0
    ) {
      throwStatusError(403, 'Artifact is outside the verified scope');
    }
  }
}

/**
 * Checks an untrusted command against the protocol and returns the same
 * object, now typed. Throws a status error describing the first violation.
 */
export function validateCommand(command: any): ExecutionCommand {
  if (!command || command.protocol !== PROTOCOL) {
    throwStatusError(400, 'Unsupported execution protocol');
  }
  assertIdentifier(command.application);
  assertIdentifier(command.module);
  assertSubject(command.realm);
  assertSubject(command.subject);
  assertSubject(command.resource);
  normalizeUuid(command.executionId);
  normalizeUuid(command.requestId);
  if (!EXECUTION_OPERATIONS.includes(command.operation)) {
    throwStatusError(400, 'Unsupported execution operation');
  }
  assertRequestLifetime(command.issuedAt, command.expiresAt);
  if (command.operation === 'execute') {
    assertExecutePayload(command);
  }
  // Fails on values that cannot be signed deterministically.
  canonical(command);
  return command;
}
