import { digest } from './canonical';
import { PROTOCOL } from './constants';
import { throwStatusError } from './errors';
import type { ApplicationPrincipal, ExecutionRecord } from './types';
import { assertIdentifier, assertSubject, normalizeUuid } from './validation';

const ARTIFACT_SCOPE_HASH_LENGTH = 48;
// "ep-" + 60 hex characters = 63, the Kubernetes DNS label limit.
const JOB_NAME_HASH_LENGTH = 60;

/**
 * Storage namespace for artifacts of one actor/resource/module inside an
 * application, e.g. `espeon-<48 hex chars>`.
 */
export function artifactScope(
  application: string,
  realm: string,
  owner: string,
  resource: string,
  module: string = 'default',
): string {
  assertIdentifier(application);
  assertIdentifier(module);
  [realm, owner, resource].forEach(assertSubject);
  const scopeHash = digest([realm, owner, module, resource]);
  return application + '-' + scopeHash.slice(0, ARTIFACT_SCOPE_HASH_LENGTH);
}

/**
 * Kubernetes job name for an execution: `ep-` followed by 60 hex characters.
 * The full application and normalized execution UUID are hashed together
 * rather than truncating the application namespace; the full scope remains
 * available in trusted labels.
 */
export function jobName(application: string, executionId: string): string {
  assertIdentifier(application);
  const jobHash = digest([PROTOCOL, application, normalizeUuid(executionId)]);
  return 'ep-' + jobHash.slice(0, JOB_NAME_HASH_LENGTH);
}

/** Ensures the principal belongs to the expected application and realm. */
export function principalFor(
  principal: ApplicationPrincipal,
  application: string,
  realm: string,
): ApplicationPrincipal {
  if (
    !principal ||
    principal.application !== application ||
    principal.realm !== realm
  ) {
    throwStatusError(403, 'Principal belongs to another application or realm');
  }
  return { application, realm, subject: assertSubject(principal.subject) };
}

type ScopeFields = Pick<
  ExecutionRecord,
  'application' | 'realm' | 'subject' | 'resource' | 'module'
>;

/** True when `record` exists and has exactly the scope of `command`. */
export function isSameScope(
  record: ExecutionRecord | null | undefined,
  command: ScopeFields,
): record is ExecutionRecord {
  return (
    !!record &&
    record.application === command.application &&
    record.realm === command.realm &&
    record.subject === command.subject &&
    record.resource === command.resource &&
    record.module === command.module
  );
}
