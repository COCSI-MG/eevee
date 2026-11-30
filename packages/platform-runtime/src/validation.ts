import { throwStatusError } from './errors';

const IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
const CONTROL_CHARACTER_PATTERN = /[\x00-\x1f]/;
const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const MAX_SUBJECT_LENGTH = 160;

export const WORKER_TYPE_PATTERN = /^[a-z0-9_]{1,64}$/;
export const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

/** Application and module identifiers: short, lowercase, DNS-friendly. */
export function assertIdentifier(value: unknown): string {
  if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) {
    throwStatusError(400, 'Invalid application or module identifier');
  }
  return value;
}

/** Realms, subjects and resources: non-empty, bounded, no control characters. */
export function assertSubject(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value ||
    value.length > MAX_SUBJECT_LENGTH ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    throwStatusError(400, 'Invalid subject or resource');
  }
  return value;
}

/** Validates an execution/request UUID and returns its lowercase form. */
export function normalizeUuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throwStatusError(400, 'Invalid execution/request identifier');
  }
  return value.toLowerCase();
}
