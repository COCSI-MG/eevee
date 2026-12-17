import { assertTokenContext, requireApplicationContext } from './context';
import { uniqueNonEmptyStrings } from './string-list';
import type { ApplicationContext, Identity, Principal } from './types';

/**
 * Builds an immutable principal for an application-owned account.
 * Numeric subjects are converted to strings; roles and permissions are deduplicated.
 */
export function createPrincipal(
  context: ApplicationContext,
  identity: Identity,
): Principal {
  const trusted = requireApplicationContext(context);
  const hasSubject =
    !!identity &&
    ['number', 'string'].includes(typeof identity.subject) &&
    String(identity.subject).length > 0;
  if (!hasSubject) {
    throw new TypeError('An application-owned subject is required');
  }

  return Object.freeze({
    ...trusted,
    subject: String(identity.subject),
    roles: Object.freeze(uniqueNonEmptyStrings(identity.roles)),
    permissions: Object.freeze(uniqueNonEmptyStrings(identity.permissions)),
  });
}

/** Returns the principal unchanged if it is well-formed and matches the context. */
export function validatePrincipal(
  principal: Principal,
  context: ApplicationContext,
): Principal {
  assertTokenContext(principal, context);
  const isWellFormed =
    !!principal &&
    typeof principal.subject === 'string' &&
    !!principal.subject &&
    Array.isArray(principal.roles) &&
    Array.isArray(principal.permissions);
  if (!isWellFormed) {
    throw new Error('Invalid principal');
  }
  return principal;
}
