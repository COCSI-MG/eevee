import type { ApplicationContext, Compatibility } from './types';

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Returns a copy of the trusted `{ application, realm }` pair.
 * Throws a TypeError when either value is missing or blank.
 */
export function requireApplicationContext(
  context: unknown,
): ApplicationContext {
  const candidate = context as Partial<ApplicationContext> | null | undefined;
  if (
    !candidate ||
    !isNonBlankString(candidate.application) ||
    !isNonBlankString(candidate.realm)
  ) {
    throw new TypeError('Trusted application and realm are required');
  }
  return { application: candidate.application, realm: candidate.realm };
}

/**
 * Ensures token claims belong to the expected application and realm.
 * Legacy tokens without both claims are accepted only when explicitly allowed.
 */
export function assertTokenContext(
  claims: unknown,
  context: ApplicationContext,
  { allowLegacyUnscoped = false }: Compatibility = {},
): void {
  const expected = requireApplicationContext(context);
  if (!claims || typeof claims !== 'object') {
    throw new Error('Invalid token claims');
  }

  const scoped = claims as Partial<ApplicationContext>;
  const isLegacyUnscoped =
    scoped.application === undefined && scoped.realm === undefined;
  if (allowLegacyUnscoped && isLegacyUnscoped) {
    return;
  }

  if (
    scoped.application !== expected.application ||
    scoped.realm !== expected.realm
  ) {
    throw new Error('Token belongs to another application or realm');
  }
}
