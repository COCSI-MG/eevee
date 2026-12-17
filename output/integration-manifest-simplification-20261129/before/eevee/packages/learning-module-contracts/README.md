# EEVEE Learning Module Contracts

`@cocsi-mg/eevee-learning-module-contracts` is the versioned server-to-server
contract for EEVEE learning modules. It provides public request/response types
and a backend client for catalog, authorized activity context and quiz attempts.

It does not expose EEVEE database entities, SQL access, ORM repositories,
browser credentials or platform signing keys. A module backend receives a
module-specific workload credential through trusted deployment configuration and
forwards a verified short-lived user module assertion on each request.

```ts
import { createLearningModuleClient } from '@cocsi-mg/eevee-learning-module-contracts';

const client = createLearningModuleClient({
  endpoint: process.env.EEVEE_LEARNING_INTEGRATION_URL!,
  moduleId: 'sql-practice',
  credential: process.env.EEVEE_MODULE_SERVICE_CREDENTIAL!,
});

const context = await client.getContext(externalActivityId, userAssertion);
```

The client runs only in the module backend. Never put its credential or a user
assertion in browser code or `VITE_*`/`NEXT_PUBLIC_*` configuration.

The platform accepts the following HTTP headers:

- `X-EEVEE-Module-Credential`: opaque workload credential for exactly one
  module;
- `X-EEVEE-Module-Assertion`: short-lived assertion created from that user's
  scoped module session;
- `X-EEVEE-Learning-Module`: module identifier; it must match the credential;
- `Idempotency-Key`: required for mutation requests.

Run `npm run build && npm test` before publishing.

## Module definitions and automatic health registration

The package's npm identity/version/exports are in [package.json](package.json).
The shared `IntegrationModuleDefinition` and `IntegrationManifestV1` types,
`parseIntegrationManifest` validator and `integrationHealthPath` resolver are in
[src/integration-manifest.ts](src/integration-manifest.ts). The exported
[integration-manifest.schema.json](integration-manifest.schema.json) describes
the same portable manifest contract.

Each application exports `integration/manifest.json`. Its `moduleDefinition`
declares the stable module `id`, visible `label`/`icon`, public `route`, public
`healthPath` and allowed roles. `routing.backendPort` and
`routing.preservePrefix` describe how its backend is reached. The module ID is
independent of npm's `package.json.name`.

```ts
import {
  parseIntegrationManifest,
  integrationHealthPath,
} from '@cocsi-mg/eevee-learning-module-contracts';

const manifest = parseIntegrationManifest(reviewedManifestJson);
const backendHealthPath = integrationHealthPath(manifest);
```

EEVEE registration uses these fields to derive a private backend health URL.
For ESPEON, public `/modules/espeon/api/healthz` plus `preservePrefix: false`
becomes backend `/healthz`; local port 3200 gives
`http://127.0.0.1:3200/healthz`. Preserved paths, such as Ninetails, remain
unchanged. Deployment addresses belong to host bindings, outside the portable
package. The resolved target is stored in the server's module registration
and omitted from browser responses. No separate health URL map is required.

The module implements a read-only `GET` at that backend path: JSON
`{"status":"ok"}` with HTTP 200 when ready, a non-2xx response otherwise.
The EEVEE API probes enabled modules directly and reports their status.
Stopped/disabled modules never gate core EEVEE startup. Separate applications
may use different Node versions; packages installed in EEVEE support Node 22.

## Shared activity catalog (0.2)

The shared activity API adds `ActivityProvider`, `ActivityExperience`, `ActivityRegistry`, public activity/context/outcome projectors, `createPublicContentProjector` and `createActivityHostClient`. It is the preferred integration for new subsystems. The older fixed learning-module client above remains for existing consumers; its `Idempotency-Key` header does not replace the activity API's `operationId` body field.

```ts
const project = createPublicContentProjector({
  type: 'object',
  required: ['prompt'],
  properties: { prompt: { type: 'string', maxLength: 10000 } },
});
const host = createActivityHostClient({
  endpoint: 'https://eevee.example.edu/api/v1/activity-integration/v1',
  moduleId: 'reviewed-module',
  credential: process.env.MODULE_SERVICE_CREDENTIAL!,
  contentProjectors: new Map([['reviewed.prompt/v1', project]]),
});
const activity = await host.context(
  {
    providerId: 'reviewed-module',
    activityId: bindingId,
    classId: '12',
  },
  userAssertion,
);
await host.progress(
  {
    reference: activity.activity.reference,
    classId: activity.activity.classId,
    operationId: crypto.randomUUID(),
    state: 'submitted',
  },
  userAssertion,
);
```

Register reviewed provider/experience metadata and an allowlisted public content schema in the host deployment. Native and remote summaries use the same versioned envelope; client rendering never selects a provider-specific component. Capabilities and teacher policy control compatible launch experiences for the existing activity identity. The generic progress API accepts practice status only, not arbitrary module-supplied grades.

The host client verifies reference/class identity, bounded responses, timeout, redirect policy and public projections. HTTPS is required except explicit qualified `.svc` cluster endpoints. A current principal check is available as `host.principal(assertion)`. Credentials/assertions stay on servers. Staff evidence, review data, private keys, answer keys and runtime connection details never belong in these public schemas. Unknown schemas fail closed.

See the repository's `docs/shared-activity-catalog.md` for the host/provider protocol and `infrastructure/release/` for coordinated deployment configuration. Build and test source before preparing a new version; never overwrite a previously published archive.

An experience can also register independently through `ACTIVITY_EXPERIENCES_JSON` to render an existing provider's canonical activities. Reviewed `providerIds`, capability alternatives, route prefix and dedicated workload identity define its scope. Optional `authoringProviderIds` grant access to the host's managed assessment port, not direct database access.

Server consumers use `host.learning(operation, body, assertion)` for `classes`, `class-create`, `authoring-context`, `authoring-save`, `seed`, `attempts` and `history`. Each call rechecks the current principal and class authority in EEVEE. The authoring operations are staff-only and can return private question definitions; never cache or include those results in public context. Seed preview returns metadata without writes. Apply links immutable source keys to existing canonical records or creates drafts without overwriting teacher content/attempts. Quiz callbacks provide answers plus a UUIDv4 `operationId`, never a client score. A receipt and its attempt commit in the same transaction; retry an uncertain acknowledgement with the same UUID and payload.

Browser consumers use `createModuleBrowserSession({moduleId}).ensure()` before calling their own module API. It mints an audience-bound HttpOnly module session through the same-origin host, renews an expired EEVEE cookie once, handles a cross-tab refresh race and shares concurrent renewal calls. It never reads a cookie, assertion or workload secret in JavaScript, follows no redirects and never retries a task mutation. Revoked/disabled modules and failed renewals remain denied. The API prefix defaults to `/api/v1` and must be a safe same-origin path.
