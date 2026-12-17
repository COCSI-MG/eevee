import { assertIdentifier, normalizeUuid } from './validation';

const STATE_KEY_PREFIX = 'eevee:platform:v1:';

/**
 * State key of an execution record:
 * `eevee:platform:v1:<application>:<lowercase execution UUID>`.
 */
export function keyFor(command: any): string {
  return (
    STATE_KEY_PREFIX +
    assertIdentifier(command.application) +
    ':' +
    normalizeUuid(command.executionId)
  );
}

/** Claim key that makes each signed request usable only once. */
export function requestClaimKey(command: {
  application: string;
  requestId: string;
}): string {
  return 'request:' + command.application + ':' + command.requestId;
}

/** Claim key that lets only one dispatcher start a given job. */
export function dispatchClaimKey(jobName: string): string {
  return 'dispatch:' + jobName;
}
