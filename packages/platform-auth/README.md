# @cocsi-mg/eevee-platform-auth

Application-owned authentication primitives.

This package shares authentication orchestration and permission checks, not accounts, sessions, credentials, cookies, signing keys, or a database. It has no production dependencies and reads no environment variables. Each application supplies its own repository, password verifier, JWT implementation/key and identity/claim mapping.

`authenticateCredentials` implements shared repository lookup and awaited password verification. Both EEVEE password login and ESPEON login call this core. `createAuthentication` builds the ESPEON token adapter around it; EEVEE retains its own refresh/session issuance. Newly issued tokens contain the caller's trusted `application` and `realm` context. `verifyToken` delegates signature/expiry checks to that application's JWT port and then validates context and an optional application-specific claim validator. JWT ports must enforce a safe algorithm policy and expiration according to their existing application contract.

`createPrincipal` creates an immutable `{application, realm, subject, roles, permissions}`. Numeric account IDs are not a global identity: identical IDs in EEVEE and ESPEON identify unrelated accounts. Principal construction and permission mappings belong to trusted server adapters, never request bodies. `createPermissionPolicy(context, grants)` denies missing principals, mismatched contexts and unregistered operations. An operation must be registered even when a principal has that permission explicitly.

## Integration boundaries

- EEVEE retains cookie extraction, Passport/JWT verification, active-account reload, current-role resolution and refresh-token rotation. Its RolesGuard retains the existing allow behavior for routes without role metadata; only declared role matching delegates to this package. New module permissions use an explicit policy instead of silently changing all legacy routes.
- ESPEON retains its `/token` controller's nested response, raw Authorization token protocol, ten-hour JWTs and WebSocket cookie name. Its adapter injects only its own account repository and key. New tokens add scope claims. HTTP and WebSocket verification share the same scope and legacy-shape validation. Existing routes do not gain speculative role restrictions.
- ESPEON has no verified module-role/permission mapping yet. Its request principal therefore carries empty roles/permissions and new execution routes deny by default until a separate explicit server-owned mapping is implemented and reviewed. Token/body fields named roles or permissions are not trusted by this adapter.

## Explicit legacy compatibility

Old application JWTs did not contain application/realm. Compatibility is allowed only when both claims are absent; partial or foreign claims always reject. ESPEON additionally requires positive integer userId plus username. EEVEE requires positive integer userId plus email and a known EEVEE role; EEVEE then reloads the account. These shape checks reject the other application's current legacy token shape, including when IDs match or a key is mistakenly reused.

This is not cryptographic isolation for arbitrary legacy tokens deliberately containing both shapes. Applications must retain distinct secret keys/accounts/session stores. Do not reuse one application's JWT key in another. Removing legacy compatibility requires a separate session-expiry/migration decision; this foundation does not revoke existing sessions or change credential configuration.

## Usage

The package is published as CommonJS with TypeScript declarations.

```ts
// TypeScript / CommonJS consumers (e.g. EEVEE platform-api)
import {
  assertTokenContext,
  authenticateCredentials,
  roleAllowed,
} from '@cocsi-mg/eevee-platform-auth';
```

```js
// Node ESM consumers (e.g. ESPEON backend): default import is the exports object;
// named imports also work.
import platformAuth from '@cocsi-mg/eevee-platform-auth';

const context = { application: 'espeon', realm: 'espeon' };
const principal = platformAuth.createPrincipal(context, { subject: 7 });
const policy = platformAuth.createPermissionPolicy(context, {
  'execution:run': ['teacher'],
});
policy.allows(principal, 'execution:run'); // false: no matching role
```

Public API: `authenticateCredentials`, `assertTokenContext`, `createPrincipal`,
`validatePrincipal`, `roleAllowed`, `createPermissionPolicy`,
`createAuthentication` and the types `ApplicationContext`, `Principal`,
`Identity` and `Compatibility`.

## Source layout

```text
src/
  index.ts           public entry point (re-exports only)
  types.ts           public types and port interfaces
  context.ts         trusted application/realm checks, assertTokenContext
  principal.ts       createPrincipal, validatePrincipal
  permissions.ts     roleAllowed, createPermissionPolicy
  credentials.ts     authenticateCredentials
  authentication.ts  createAuthentication (login + verifyToken orchestration)
  string-list.ts     role/permission list normalisation
test/
  auth.test.cjs      node:test suite, runs against dist/
```

`tsc` compiles `src/` to `dist/` (CommonJS + `.d.ts`), using
`../tsconfig.base.json`. Only `dist/` and this README are published.

## Development

```sh
npm install
npm run build      # clean dist/ and compile with tsc
npm test           # node --test against dist/ (build first)
npm run typecheck  # tsc --noEmit
npm run format     # prettier (config in ../.prettierrc)
```

`prepublishOnly` runs the build and the tests.

## Validation

Run `npm run build` and then `npm test` in `packages/platform-auth`. Tests use synthetic HMAC JWT ports and independent in-memory repositories, with different signing keys and identical numeric IDs, plus same-key scope rejection and deny-by-default permissions. ESPEON's `backend/source/platform/auth.test.js` additionally exercises the adapter with real jsonwebtoken and synthetic keys only. No test reads an application env file or account database.

This package does not implement a shared login provider, SSO, user provisioning, refresh sessions, password hashing defaults, or a production identity migration.
