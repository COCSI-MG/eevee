import { createHash } from 'node:crypto';
import { throwStatusError } from './errors';

const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Serializes JSON-compatible data deterministically (object keys sorted).
 * Rejects values that JSON would silently alter, such as `undefined`,
 * non-finite numbers, class instances and prototype-polluting keys.
 */
export function canonical(value: unknown): string {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonical).join(',') + ']';
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    if (keys.some((key) => UNSAFE_KEYS.includes(key))) {
      throwStatusError(400, 'Unsafe protocol key');
    }
    const members = keys.map(
      (key) => JSON.stringify(key) + ':' + canonical(value[key]),
    );
    return '{' + members.join(',') + '}';
  }
  throwStatusError(400, 'Unsupported protocol value');
}

/** SHA-256 hex digest of a string, or of the canonical form of any other value. */
export function digest(value: unknown): string {
  return createHash('sha256')
    .update(typeof value === 'string' ? value : canonical(value))
    .digest('hex');
}
