# Integration simplification review — 2026-11-29

Implemented across EEVEE, ESPEON, Ninetails and Exercícios. No commits, Git pushes,
package publication, database writes or deployment were performed. Existing
working changes and Git index entries were preserved. Existing published package
archives were not changed. Running application servers were not stopped.

## Author-facing contract

Each application exports `integration/manifest.json` with seven required fields:
`version`, `id`, `label`, `description`, `icon`, `activities`, `launch`, plus an
optional `health` path. It defaults to `api/healthz` when omitted. All three
application manifests now show that path explicitly. A custom path such as
`api/ready` uses the same backend prefix handling. Schema/parser/registration
validation covers both explicit and inferred health paths.
EEVEE keeps reviewed copies in `integrations/manifests/`.

The shared package is now `@cocsi-mg/eevee-integration-module`, at
`packages/integration-module/package.json`. Its renamed 0.2.0 source is local and
unpublished. All five installed consumers load the renamed SDK. Package imports,
lockfiles, headers, configuration keys and active documentation were updated.
Existing private key values were retained.

The manifest does not select/install packages or contain ports, secrets, roles,
provider schemas, capability lists or repeated route prefixes. `version: 1`
identifies this manifest contract; npm package versions remain in `package.json`.

EEVEE owns enablement and deployment addresses in `integrations/catalog.json`.
A single-process application needs one local port; ESPEON retains its actual
frontend/backend/WebSocket ports. `integrations/registration.mjs` derives health
paths, credential names and host activity registrations. The default is disabled.

## Integration review and fixes

- There is one primary backend client: `createIntegrationModuleClient`. The
  assessment-only compatibility client lives under `./legacy-assessment` as
  `createLegacyAssessmentClient`, rather than competing at the root export.
- Parser errors identify the field and give a concrete correction. Old nested
  manifests are rejected, preventing silent partial configuration.
- Ninetails registration no longer duplicates its native fallback experience.
  The real ActivityService accepts its existing `/ninetails/` mount and generates
  a working assignment launch path. Unsupported assignment runtimes are still
  excluded.
- ESPEON accepts the simple generated activity link without a redundant
  `activityProvider` query parameter. The module ID is consistently `espeon`.
- Disabled modules are filtered before frontend startup reads their manifests.
  An isolated EEVEE copy starts registration loading with a disabled manifest
  missing and with no sibling repositories present.
- Health checks are resolved at the platform API and do not require frontend
  proxy checks or a process manager. Backend addresses are omitted from public
  module/status responses. No startup orchestration was added.
- The generated private `.env.integrations` is now explicitly ignored by Git;
  the generator's private key state was already ignored.
- EEVEE retains Node 22; Ninetails retains Node 24. Applications keep independent
  dependencies and processes. Existing source IDs, class bindings, attempts and
  assessment records were not renamed. Public content projection and staff-only
  detection evidence boundaries remain enforced.

The supported activity sources are deliberately bounded: ESPEON's owned SQL
content (`self`), EEVEE worker assignments (`assignments`), and existing exercises
and quizzes (`learning`). A new owned content format requires a reviewed public
data adapter in code. The manifest is not an arbitrary plugin/schema framework.

## Validation

| Check | Result |
| --- | --- |
| EEVEE API, Node 22 | 599 passed, 12 skipped; TypeScript passed |
| EEVEE frontend, Node 22 | 104 passed, 7 skipped; TypeScript passed |
| Ninetails, Node 24 | 110 passed; TypeScript passed |
| ESPEON backend, Node 22 | 109 passed, 1 skipped |
| ESPEON frontend | 21 passed; Vite production build passed |
| Exercícios, Node 24 | 5 curriculum and 8 UI tests passed; TypeScript passed |
| SDK, routing, repository boundaries and real host registration | 40 passed |
| Host tests after optional-manifest startup fix | 10 passed |
| Actual SDK archive in an isolated consumer | Node 22 runtime and strict NodeNext declarations passed |
| Generated release values | Helm lint and template passed; nothing deployed |
| Source/host manifests | All three copies equal; seven required fields plus optional health |
| Installed SDK consumers | API, frontend, ESPEON backend, Ninetails, Exercícios passed |

The packed SDK includes its schema and legacy subpath and requires no source
checkout at runtime. See `packed-sdk.json` and `consumers.json`. API/frontend
JSON reports and SDK/ESPEON logs are alongside this report.

The package archive and full-suite counts above record the initial simplification
before the optional-health follow-up. For that follow-up, the SDK was rebuilt,
all five installed consumers were refreshed, and the 41 SDK/host/routing/boundary
tests plus 15 API health/registry tests passed. API TypeScript checking also
passed. Health targets for the existing apps are unchanged.

Production Next builds for EEVEE frontend, Ninetails and Exercícios were not run,
to avoid overwriting development servers' active `.next` output. Their
typechecks/tests passed. This is code, package and synthetic integration
validation, not a complete interactive browser journey against all live apps.

## Loading the changes locally

Review and enable the desired entries in `integrations/catalog.json`, then run
`make configure-local`. Restart the application servers in their own repositories
to load the renamed package/header/configuration. Start each application with its
own runtime. EEVEE's normal Make startup commands remain direct npm commands.

No publication is required for the current local file dependencies. Publishing
the new npm package name, committing, and deployment remain separate future
actions.
