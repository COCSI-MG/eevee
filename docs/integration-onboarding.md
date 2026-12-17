# Integrating an application

The current integration uses one small manifest and the shared
`@cocsi-mg/eevee-integration-module` SDK. EEVEE and each application retain their
own runtime, dependency installation and deployment. Modules are optional.

## 1. Consume the SDK

The current local source is [packages/integration-module](../packages/integration-module).
Its npm definition is [package.json](../packages/integration-module/package.json).
For a sibling application in this workspace:

```json
{
  "dependencies": {
    "@cocsi-mg/eevee-integration-module": "file:../eevee/packages/integration-module"
  }
}
```

Build the SDK first when its source changes. The new package name has not been
published; local setup does not need publication. The previous published name
and archives remain untouched.

## 2. Write one application manifest

Use [the shared contract and examples](../packages/integration-module/README.md).
The fields are `version`, `id`, `label`, `description`, `icon`, `activities` and
`launch`, plus optional `health`. ESPEON is a concrete [module-owned content example](../integrations/manifests/espeon.json).
Ninetails opens [existing assignments](../integrations/manifests/ninetails.json);
Exercícios opens [existing exercises/quizzes](../integrations/manifests/learning-exercises.json).

Do not put package names, relative package pointers, deployment ports, secrets,
role lists or capability expressions in the manifest. A module ID is a stable
slug, not an ID requested from npm/GitHub. Its npm package name can differ.

`launch` is relative to the module mount. The host composes and validates the
final URL. Existing routes, canonical source IDs and attempt history remain
intact. New public content formats require a reviewed adapter in code.

`health` is also relative to the module mount and uses the module API namespace.
Set `"health": "api/healthz"` explicitly or omit it to use that default. A custom
path such as `api/ready` follows the same backend prefix handling. The path has
no hostname, port, query or placeholders.

## 3. Bind the application in EEVEE

The host reviews the manifest, stores a copy in `integrations/manifests/`, and
adds its deployment binding to `integrations/catalog.json`. The host supplies
addresses/ports and enablement; the registration code generates routes, health,
credentials names and activity metadata. There is no npm/plugin installation
from manifest input and no need to hand-write provider/experience JSON.

Run `make integrations` to validate and inspect the result, then
`make configure-local` and restart the API/frontend. Start the external app from
its own repository. See [registration/startup](../integrations/README.md).

## 4. Implement the standard module behavior

Use `createModuleBrowserSession` for the HttpOnly module session and
`createIntegrationModuleClient` in the backend for the authorized activity API.
Workload credentials stay on servers; host operations recheck current accounts,
class membership and teacher authority. Public projectors select permitted
fields; grades and staff detection evidence are not accepted as public content.

Activity owners implement the catalog/context HTTP protocol; ESPEON supplies
the current reviewed SQL adapter. Assignment/exercise viewers reuse EEVEE's
canonical records through the fixed SDK APIs rather than duplicating grades or
attempts. Teacher authoring/seed operations remain explicit, class-authorized
host operations. Seed-created records are drafts.

Expose the registered read-only health path with HTTP 200 JSON
`{"status":"ok"}` when ready, and a non-2xx response otherwise. The Platform API
checks it directly. Disabled or stopped modules do not prevent core EEVEE startup.

For a local test, keep EEVEE on Node 22 and select each module's own runtime in
its own terminal. On Windows, pin each terminal's PATH to its actual version
directory when using multiple Node versions; NVM's shared symlink is global.

## 5. Validate with existing users and activities

Check teacher/student navigation, native grading, module launch, session renewal,
revoked membership and stopped-module status. Verify existing IDs/history stay
the same and student responses contain no private answers, credentials or staff
evidence. These checks do not require deploying or publishing packages.
