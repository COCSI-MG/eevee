# Register an integration

An application exports one small `integration/manifest.json`. EEVEE keeps
reviewed copies in [manifests/](manifests/), selected by [catalog.json](catalog.json).
The manifest supplies the app identity, display text, task type and relative
launch link, plus an optional health path. It never selects/installs an npm package
or starts an application.

| Application | Task type | Manifest |
| --- | --- | --- |
| Ninetails | Programming project (`project`) | [ninetails.json](manifests/ninetails.json) |
| ESPEON | SQL lab (`sql`) | [espeon.json](manifests/espeon.json) |
| Exercícios | Practice or quiz (`exercise`) | [learning-exercises.json](manifests/learning-exercises.json) |

The shared SDK is [packages/integration-module](../packages/integration-module).
Its [package.json](../packages/integration-module/package.json) defines npm
identity/version/exports; [integration-manifest.ts](../packages/integration-module/src/integration-manifest.ts)
defines the seven required fields, optional `health`, and useful validation messages.

## Host configuration

Modules are optional and disabled by default. The catalog holds the deployment
information an operator supplies once: local frontend/backend ports, optional
WebSocket port, backend prefix handling and release service addresses. These
values are outside the application manifest so each environment can differ.
A single-process app needs just `local: {"port": 3202}`; separate frontend/API
ports are used only where the app actually has separate processes.
EEVEE starts without external repositories or responding module backends.

[registration.mjs](registration.mjs) generates the repetitive host records:
routes, resolved health targets, credential-variable names and activity registrations.
The `sql` contract uses the reviewed SQL payload. Project modules
keep the supported Node/Python/React checks; exercise viewers retain canonical
assessment records and teacher-only authoring checks. This file contains host
policy, not another per-module form for authors to copy.

```powershell
make integrations
make configure-local
```

`make integrations` validates manifests and prints the resolved local health
URLs. `make configure-local` writes the host's ignored `.env.integrations`,
reusing existing keys. It never writes an external application's environment.
Explicit `platform-api/.env` values take precedence over generated settings.

1. Review the application manifest and its catalog deployment binding.
2. Set only the desired catalog entries to `enabled: true`.
3. Run `make configure-local`, then restart the API/frontend in their own terminals.
4. Start the selected application from its own repository, with its own runtime.
5. Refresh `/modules`. A stopped app is unavailable; EEVEE remains usable.

EEVEE uses Node 22; Ninetails retains Node 24. Each has its own dependencies.
The regular Make targets still run npm directly. Source/provider IDs, class
bindings and attempt history are not renamed when the SDK name changes.

## Health and release configuration

Health is part of registration. Set `"health": "api/healthz"` in the application
manifest to show the endpoint explicitly, or omit the field to use that default.
The path is relative to the module mount, under `api/`; for example `api/ready`
selects a different health route. The host applies its normal API prefix handling
and adds the backend address from the catalog. No URL/port is repeated in the
manifest. Modules expose the corresponding read-only backend health route
returning JSON `{"status":"ok"}`. EEVEE probes the resolved backend directly;
checks do not go through the frontend proxy or gate core startup. Internal
addresses are omitted from public module/status responses.

For the current local bindings, targets are Ninetails `3100/ninetails/api/healthz`,
ESPEON `3200/healthz` and Exercícios `3202/modules/learning-exercises/api/healthz`
on loopback. No separate health map is required.

`make sync-integrations` generates EEVEE release values from the same definitions;
it does not install apps, publish packages or deploy anything. Credentials are
server-only configuration and must be supplied privately to the corresponding
application. Public activity data excludes answers and staff detection evidence.

## Discipline and activity ownership

In **Turmas → Editar → Módulos desta disciplina**, select the modules that the
course uses. New disciplines default to EEVEE; none, some, or all modules may be
selected. Existing disciplines retain modules already used by their activities.
Disabling a module preserves activities and results, and blocks creation and
launches for that module in that discipline. This is checked by the API too.

**Nova atividade** asks for the discipline and shows only its selected modules.
Each activity has exactly one module owner. A Ninetails project uses the shared
worker/storage services internally, but has only the Ninetails launch and editor.
The owner of an existing activity cannot be changed by editing its form.

Each module implements these conventional pages inside its mount:

- `activities/new?classId=30`: its own creation form.
- `activities/{activityId}/edit?classId=30`: its own edit form.

The manifest's `taskType` selects one of three fixed contracts: `project`
(starter files, runtime, evaluation), `sql` (initial database, SQL questions),
or `exercise` (practice or quiz). It does not define a new permissions scheme.
`launch` is still the student route; `health` is optional and defaults to
`api/healthz`. Runtimes, packages, ports and startup remain separate per repo.

The local migration `1796040000000-ClassActivityModulesAndAuthoring` adds
course module selection and project ownership. Previously Ninetails-enabled
projects become Ninetails-only, preserving their IDs, submissions and grades.
