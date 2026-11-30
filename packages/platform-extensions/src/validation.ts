import {
  IDENTIFIER_PATTERN,
  KNOWN_CAPABILITIES,
  MAX_LIST_LENGTH,
  type Capability,
} from './constants.js';
import { throwPolicyError } from './errors.js';

export function hasOwnProperty(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

/** Requires a non-array object whose keys are all in `allowedKeys`. */
export function assertPlainRecord(
  value: unknown,
  allowedKeys: readonly string[],
  label: string,
): asserts value is Record<string, unknown> {
  const isPlainRecord =
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => allowedKeys.includes(key));
  if (!isPlainRecord) {
    throwPolicyError(`Invalid ${label}`);
  }
}

/** Copies a bounded list of distinct strings. */
export function readUniqueStrings(value: unknown, label: string): string[] {
  const isValid =
    Array.isArray(value) &&
    value.length <= MAX_LIST_LENGTH &&
    value.every((item) => typeof item === 'string') &&
    new Set(value).size === value.length;
  if (!isValid) {
    throwPolicyError(`Invalid ${label}`);
  }
  return [...value];
}

export function readIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) {
    throwPolicyError(`Invalid ${label}`);
  }
  return value;
}

/** Requires the exact form `applicationId:moduleId:action`. */
export function readScopedPermission(
  value: string,
  applicationId: string,
  moduleId: string,
): string {
  const prefix = `${applicationId}:${moduleId}:`;
  const action = value.slice(prefix.length);
  if (!value.startsWith(prefix) || !IDENTIFIER_PATTERN.test(action)) {
    throwPolicyError(
      'Permission must be scoped to this application and module',
    );
  }
  return value;
}

export function readCapabilities(value: unknown): Capability[] {
  const items = readUniqueStrings(value, 'capabilities');
  if (items.some((item) => !isKnownCapability(item))) {
    throwPolicyError('Unknown capability');
  }
  return items as Capability[];
}

function isKnownCapability(value: string): value is Capability {
  return (KNOWN_CAPABILITIES as readonly string[]).includes(value);
}
