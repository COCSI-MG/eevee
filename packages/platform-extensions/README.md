# @cocsi-mg/eevee-platform-extensions

Trusted platform extensions foundation: descriptor contract schema major 1,
dependency-free ESM plus TypeScript declarations.

Host registers only reviewed, statically imported descriptors with `registerTrusted`.
There is no installer, downloading, dynamic import, executable entrypoint, hook,
commerce or untrusted plugin execution. Marketplace/evolution-stone installation
is future work, not an implemented safety claim.

`new TrustedExtensionRegistry({applicationId, allowedCapabilities, allowedPermissions})`
starts with no implicit policy. Module descriptors use schemaVersion 1, applicationId,
moduleId, semantic version, requested capabilities, scoped permissions and required
module/major pairs. Known capabilities are `execution.batch` and `ui.navigation`.
Interactive/stateful sessions are deliberately unsupported. Unknown schema majors,
capabilities, dependencies, dependency majors and extra fields fail closed.

Register dependencies before their dependents. All modules start disabled. Explicit
`enable(moduleId, {capabilities, permissions})` grants only a subset of the reviewed
descriptor and host policy. A handle checks `assertCapability`/`assertPermission` at
operation time. No ambient grant is inferred. Permissions have the exact form
`application:module:action`; there are no wildcard or shared-account grants.

Disable revokes every old handle and dependent module transitively; re-enabling or
regranting does not revive old handles. This is in-process policy, not a user auth
system, distributed revocation protocol or cancellation of already-running jobs.
Consumers must separately authenticate the application/user and re-check handles
at the protected operation, not cache a boolean. This package deliberately does
not depend on the evolving execution/HMAC runtime implementation.

## Usage

The package is ESM-only (`"type": "module"`) and ships TypeScript declarations.

```js
import {
  TrustedExtensionRegistry,
  validateDescriptor,
  ExtensionPolicyError,
} from '@cocsi-mg/eevee-platform-extensions';

const registry = new TrustedExtensionRegistry({
  applicationId: 'espeon',
  allowedCapabilities: ['execution.batch'],
  allowedPermissions: ['espeon:sql-lab:execute'],
});

registry.registerTrusted({
  schemaVersion: 1,
  applicationId: 'espeon',
  moduleId: 'sql-lab',
  version: '1.0.0',
  capabilities: ['execution.batch'],
  permissions: ['espeon:sql-lab:execute'],
  requires: [],
});

const handle = registry.enable('sql-lab', {
  capabilities: ['execution.batch'],
  permissions: ['espeon:sql-lab:execute'],
});
handle.assertPermission('espeon:sql-lab:execute'); // re-check at operation time
```

Public API: `DESCRIPTOR_SCHEMA_VERSION`, `KNOWN_CAPABILITIES`,
`ExtensionPolicyError`, `validateDescriptor`, `TrustedExtensionRegistry` and the
types `Capability`, `ModuleRequirement`, `ExtensionDescriptor`,
`ExtensionGrants` and `ExtensionHandle`. Every policy failure throws
`ExtensionPolicyError`.

## Source layout

```text
src/
  index.ts       public entry point (re-exports only)
  constants.ts   schema version, known capabilities, identifier/semver patterns
  types.ts       descriptor, grant, handle and host policy types
  errors.ts      ExtensionPolicyError and the throwPolicyError helper
  validation.ts  shared input checks (records, identifiers, lists, permissions)
  descriptor.ts  validateDescriptor
  registry.ts    TrustedExtensionRegistry
test/
  registry.test.js  node:test suite, runs against dist/
```

`tsc` compiles `src/` to `dist/` (ESM, `NodeNext`, + `.d.ts`), using
`../tsconfig.base.json`. Only `dist/` and this README are published.

## Development

```sh
npm install
npm run build      # clean dist/ and compile with tsc
npm test           # node --test against dist/ (build first)
npm run typecheck  # tsc --noEmit
npm run format     # prettier (config in ../.prettierrc)
```

`prepublishOnly` runs the build and the tests. Tests use synthetic descriptors only.
