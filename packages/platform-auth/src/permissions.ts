import { requireApplicationContext } from './context';
import { validatePrincipal } from './principal';
import { uniqueNonEmptyStrings } from './string-list';
import type { ApplicationContext, PermissionPolicy, Principal } from './types';

/** True only when `role` is a string listed in `allowedRoles`. */
export function roleAllowed(
  role: unknown,
  allowedRoles: readonly string[],
): boolean {
  return (
    typeof role === 'string' &&
    Array.isArray(allowedRoles) &&
    allowedRoles.includes(role)
  );
}

function isValidPrincipal(
  principal: Principal | null | undefined,
  context: ApplicationContext,
): principal is Principal {
  try {
    validatePrincipal(principal as Principal, context);
    return true;
  } catch {
    return false;
  }
}

/**
 * Maps permission names to the application roles allowed to use them.
 * Unknown permissions, missing principals and context mismatches always deny,
 * even when the principal lists the permission explicitly.
 */
export function createPermissionPolicy(
  context: ApplicationContext,
  grants: Record<string, string[]> = {},
): PermissionPolicy {
  const trusted = requireApplicationContext(context);
  const rolesByPermission = new Map(
    Object.entries(grants).map(([permission, roles]) => [
      permission,
      uniqueNonEmptyStrings(roles),
    ]),
  );

  return Object.freeze({
    allows(
      principal: Principal | null | undefined,
      permission: string,
    ): boolean {
      if (!isValidPrincipal(principal, trusted)) {
        return false;
      }
      if (typeof permission !== 'string') {
        return false;
      }
      const allowedRoles = rolesByPermission.get(permission);
      if (allowedRoles === undefined) {
        return false;
      }
      return (
        principal.permissions.includes(permission) ||
        principal.roles.some((role) => allowedRoles.includes(role))
      );
    },
  });
}
