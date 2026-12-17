# Integration IDs and onboarding

Current manifest workflow: [catalog, icons and package definitions](../integrations/README.md). Each project owns an `integration/manifest.json` validated by the shared SDK. Local configuration and generated release values use that catalog. `make integrations` shows exact manifest/package.json paths; `make sync-integrations` regenerates release values without deploying.

This guide describes the current shared activity integration (29 November 2026). For the coordinated local test, use [the hybrid local runbook](../scripts/development/README.md). The older learning-module guide also describes legacy adapters; new activities should use the generic activity API below.

## Which ID is it?

There is no package ID to request from npm, GitHub or EEVEE before building an integration. Choose a stable lowercase slug, such as `chemistry-lab`. These identifiers have different purposes:

| Identifier | Example | Where it is defined |
| --- | --- | --- |
| npm package name | `@cocsi-mg/eevee-learning-module-contracts` | SDK `package.json` → `name`; consuming app `package.json` → `dependencies`. This identifies installed code. |
| Module ID | `learning-exercises`, `espeon` | Host `PLATFORM_MODULE_DEFINITIONS_JSON` → `id`, plus `PLATFORM_MODULES_ENABLED`. Built-in ESPEON/Ninetails metadata already exists in `platform-api/src/platform/modules/module-registry.ts`. |
| Provider ID | `assignments`, `learning`, `espeon` | Native activity registry, or host `ACTIVITY_PROVIDERS_JSON` → `id`. This identifies who supplies activity content. |
| Experience ID | `ninetails`, `learning-exercises` | Native experience registry, `ACTIVITY_EXPERIENCES_JSON` → `id`, or a provider manifest's `experience.id`. This identifies where an existing activity opens. |
| Activity reference | `{providerId: "learning", activityId: "21"}` | Canonical activity/binding records created through host APIs. These IDs are not npm package versions or module IDs. Keep existing references and attempts when moving UI. |

The IDs may share the same string for convenience, but they are not interchangeable. ESPEON is both a module/provider and its own experience. Ninetails is an experience over the existing `assignments` provider. `learning-exercises` renders the existing `learning` provider and uses EEVEE's canonical assessment records. It does not need a second content provider or a copied grade table.

The reviewed [exercise registration](../integrations/manifests/learning-exercises.json) is a concrete example. That JSON is reviewed metadata: EEVEE does **not** discover it automatically when npm installs a package. The operator registers it in [the catalog](../integrations/catalog.json). The generated Helm equivalent is [`infrastructure/release/eevee.values.yaml`](../infrastructure/release/eevee.values.yaml): `moduleDefinitions`, `activityProviders`, `activityExperiences`, `platformModules` and `config.PLATFORM_MODULES_ENABLED`. `make configure-local` writes the local API registration to ignored `platform-api/.env.integrations`.

## 1. Create the independent application and consume shared code

Use an independent repository/application beside EEVEE. Give the app its own npm `name`; this is independent of its EEVEE module ID. Consume shared packages rather than importing files from EEVEE's application source.

The generic SDK is `@cocsi-mg/eevee-learning-module-contracts`. Its current **0.2.0 source has not been published**. For this workspace, a sibling app can use:

```json
{
  "dependencies": {
    "@cocsi-mg/eevee-learning-module-contracts": "file:../eevee/packages/learning-module-contracts"
  }
}
```

Build that shared package first. When a compatible version is explicitly published later, replace the local dependency with that exact released version and regenerate the lockfile. Published 0.1.0 does not contain the new generic activity port. Optional shared UI, tokens, auth and workspace packages are separate dependencies; do not copy a framework's React runtime into a different framework/version.

## 2. Register and enable the module

Choose a stable slug matching `^[a-z][a-z0-9-]{0,62}$`. Add reviewed metadata to `PLATFORM_MODULE_DEFINITIONS_JSON`, for example:

```json
[
  {
    "id": "chemistry-lab",
    "label": "Chemistry",
    "description": "Molecule exercises",
    "route": "/modules/chemistry-lab/",
    "healthPath": "/modules/chemistry-lab/api/healthz",
    "status": "active",
    "allowedRoles": ["admin", "professor", "aluno"]
  }
]
```

Include `chemistry-lab` in `PLATFORM_MODULES_ENABLED`. Preserve other entries in both settings. Existing built-in definitions permit presentation overrides (name, description, icon), while their routes/roles remain fixed. For a new generic module the route and health path must follow the exact patterns above. You do **not** need to edit a closed SDK enum, the built-in registry or the class feed frontend.

Configure the same module ID in the module backend's `createActivityHostClient({moduleId: 'chemistry-lab', ...})` and browser session helper. The ID also determines the JWT audience and module cookie `eevee_module_chemistry-lab` scoped to `/modules/chemistry-lab/`.

## 3. Choose a content provider or an experience

**Module owns new content:** add a provider to `ACTIVITY_PROVIDERS_JSON`. It supplies authorized teacher source catalog entries and public activity context:

```json
[
  {
    "id": "chemistry",
    "moduleId": "chemistry-lab",
    "endpoint": "https://chemistry.internal.example/activity-provider/v1",
    "credentialEnv": "LEARNING_MODULE_CHEMISTRY_LAB_SERVICE_CREDENTIAL",
    "schema": "chemistry.molecule/v1",
    "publicContentSchema": {
      "type": "object",
      "required": ["prompt"],
      "properties": {"prompt": {"type": "string", "maxLength": 10000}}
    },
    "experience": {
      "id": "molecule-viewer",
      "label": "Open chemistry",
      "routePrefix": "/modules/chemistry-lab/",
      "routeTemplate": "/modules/chemistry-lab/activity/{activityId}?provider={providerId}&classId={classId}",
      "capabilities": ["chemistry.molecule/v1"]
    }
  }
]
```

Implement `GET catalog` and `GET activities/:externalId/context` using the shared provider protocol. Use bounded responses, workload credentials and audience-bound module assertions, and check the current principal/class authority. New schemas require a reviewed public field allowlist. Do not include answer keys, detection evidence or credentials in public context.

**Module renders existing content:** instead add `ACTIVITY_EXPERIENCES_JSON`, choosing existing provider IDs and capabilities, for example:

```json
[
  {
    "id": "alternate-editor",
    "moduleId": "alternate-editor",
    "label": "Open editor",
    "credentialEnv": "LEARNING_MODULE_ALTERNATE_EDITOR_SERVICE_CREDENTIAL",
    "providerIds": ["assignments"],
    "routePrefix": "/modules/alternate-editor/",
    "routeTemplate": "/modules/alternate-editor/activity/{activityId}?classId={classId}",
    "capabilitiesAny": [["eevee.assignment/v1", "programming.source/v1"]]
  }
]
```

This second example requires its own matching `alternate-editor` module definition, enabled ID and credentials. The teacher must also opt the assignment into that experience through `allowedExperiences`; registering an experience does not change existing assignments. Register one of these two generic forms for a module: the host rejects an independent experience manifest for a module already registered as a provider. A provider's own manifest includes its experience. Native Ninetails has additional supported-worker checks; do not blanket-enable it on existing assignments.

## 4. Wire sessions, workload credentials and routing

Generate separate strong server-only keys:

- Host `PLATFORM_MODULE_SESSION_SECRET_CHEMISTRY_LAB` signs short-lived module assertions. If the module verifies JWTs itself, its verifier uses the matching key/issuer/audience.
- Host `LEARNING_MODULE_CHEMISTRY_LAB_SERVICE_CREDENTIAL` is the dedicated workload credential named by `credentialEnv`. Give the matching credential to that module's backend, never to its browser.
- Module backend host endpoint: `/v1/activity-integration/v1`, using `createActivityHostClient`. Browser session helper: `createModuleBrowserSession({moduleId: 'chemistry-lab'})`, exported by the SDK, obtains/renews the HttpOnly module cookie through `/api/v1/platform/modules/chemistry-lab/session`.

Host issuance also requires current login/role. Callback operations recheck current membership and management permissions, rather than trusting old role claims. The module session key is distinct from EEVEE's core `JWT_SECRET` and from the workload credential.

Route `/modules/chemistry-lab/` on the **same browser origin** as EEVEE to the new app, preserving the prefix when that app uses a base path. Route its API and WebSockets to the intended backend with the corresponding prefix rewrite. Set the module's expected public origin to the shell's origin. Production uses the existing Helm gateway with reviewed `platformModules` routing and secret references. Local Next rewrites derive fixed loopback targets from the registered manifest's `routing` fields; restart the frontend after registration changes. Run the external app independently on its assigned ports. Registration never starts a service or installs code.

Expose the registered read-only health endpoint with JSON `{"status":"ok"}` when ready and a non-2xx response when unavailable. The shared SDK's `integrationHealthPath()` derives the backend path from `moduleDefinition.healthPath` and `routing.preservePrefix`. Registration combines it with the local backend port or catalog `backendOrigins.release`, then stores the private target with the module definition. No separate health map is needed. EEVEE's authenticated `GET /v1/platform/modules/status` probes registered targets directly; the modules page displays that result. Probes never use the frontend proxy or gate EEVEE startup. Modules are disabled by default and started independently. Each application selects its own runtime; EEVEE's Node 22 and Ninetails's Node 24 processes communicate over HTTP. Packages consumed by EEVEE must remain compatible with Node 22.

Use HTTPS for server connections outside qualified cluster `.svc` HTTP names. Local loopback HTTP requires explicit development opt-ins (`ENV=local`, non-production `NODE_ENV`, host `ACTIVITY_ALLOW_LOCAL_HTTP=true`, SDK `allowLocalHttp: true`). These exceptions do not permit arbitrary LAN HTTP or override production policy.

## 5. Link activities from EEVEE and validate

Teacher opens the class feed and **Criar ou vincular**. For a new provider, select an authorized source, create a class binding and review publication/dates. For an experience over existing content, retain canonical activity IDs and use the supported host assessment/authoring/seed ports. Seed preview/apply links the existing SQL/base/unit exercises; it does not install npm packages, accounts or enrolments. Review new draft activities before publishing.

Validate that the activity appears beside worker assignments, launches the registered experience, keeps the same class/attempt history, refreshes/logout correctly and rejects cross-class IDs, stale roles, repeated callback side effects and unsupported schemas. Verify student envelopes exclude staff-only evidence, private answers and credentials. An interactive experience may need its own isolated runtime; consuming the SDK does not provision a code-server or SQL instance.

The extension registry in `@cocsi-mg/eevee-platform-extensions` is a separate in-process capability/permission mechanism. Registering its descriptor does not register a platform module or an activity provider. Integrations that ask EEVEE to execute code additionally need the reviewed execution/worker contract and runtime policy; an ordinary activity UI/provider does not need a new worker just to appear in the feed.
