# EEVEE Integration Module

`@cocsi-mg/eevee-integration-module` supplies the shared HTTP contract, module
session helper and backend client. Applications run independently: EEVEE can
use Node 22 while Ninetails uses Node 24. It contains no editor/runtime engine,
database access, answer keys or staff detection evidence.

## Define the module

Write one `integration/manifest.json` per application. There are seven required
fields and one optional `health` path:

```json
{
  "version": 1,
  "id": "espeon",
  "label": "ESPEON",
  "description": "SQL exercises and database exploration.",
  "icon": "database",
  "taskType": "sql",
  "launch": "home?activity={activityId}&classId={classId}",
  "health": "api/healthz"
}
```

| Field               | Meaning                                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`           | Integration contract version; currently `1`.                                                                                                                                                        |
| `id`                | Stable module slug; independent of the npm package name.                                                                                                                                            |
| `label`             | Module name shown to users.                                                                                                                                                                         |
| `description`       | Short module-card description.                                                                                                                                                                      |
| `icon`              | Approved icon name; see the JSON schema.                                                                                                                                                            |
| `taskType`          | `project` for a programming project, `sql` for a SQL list/lab, or `exercise` for practices and quizzes. The module owns its activities; this never adds an alternative viewer to an EEVEE activity. |
| `launch`            | Relative activity URL; supports `{activityId}` and `{classId}`.                                                                                                                                     |
| `health` (optional) | Read-only path relative to the module mount, under `api/`. Defaults to `api/healthz` when omitted.                                                                                                  |

Addresses, ports, Node versions, secrets, roles and package references do not
belong in this file. The host owns deployment bindings and enablement. Credential
names and activity registration are generated from conventions.
Existing source IDs and attempt history are preserved. New content formats need
a reviewed public-data adapter in code; arbitrary schemas/permissions are not
configured through the manifest.

For example, `"health": "api/ready"` probes the module's `api/ready` route instead
of `api/healthz`. The path contains no host, port, query or placeholders. EEVEE
checks the backend directly and applies the normal API prefix handling: ESPEON's
`api/healthz` maps to `/healthz` on its backend. The application implements that
route and returns HTTP 200 with `{"status":"ok"}` when ready. Omitting `health`
keeps the conventional endpoint; it does not disable checks.

The [TypeScript contract](src/integration-manifest.ts) and exported
[JSON schema](integration-manifest.schema.json) describe the same fields.
The package's [package.json](package.json) controls npm name/version/exports.

## Use the backend client

```ts
import { createIntegrationModuleClient } from '@cocsi-mg/eevee-integration-module';

const host = createIntegrationModuleClient({
  endpoint: process.env.EEVEE_ACTIVITY_API_URL!,
  moduleId: 'learning-exercises',
  credential: process.env.INTEGRATION_MODULE_SERVICE_CREDENTIAL!,
  contentProjectors: reviewedPublicProjectors,
});

const context = await host.context(
  { providerId: 'learning', activityId, classId },
  userAssertion,
);
```

Credentials stay on the server. Browser code uses `createModuleBrowserSession`
to obtain/renew its HttpOnly module session. Calls recheck the current account,
class membership and teacher authority. Assessment/seed operations remain
explicit host APIs; modules cannot supply their own grades. Public projectors
strip private answers and staff evidence.

The old assessment-only client is isolated under the `./legacy-assessment`
subpath as `createLegacyAssessmentClient`; new integrations use the root client.

### Submitting a legacy-assessment attempt

`submitAttempt` takes a `kind`-discriminated payload. Use `'quiz'` when EEVEE
holds the gabarito and grades the submission:

```ts
await client.submitAttempt(externalActivityId, userAssertion, {
  kind: 'quiz',
  answers: [{ questionId: 'q1', choiceId: 'c1' }],
}, idempotencyKey);
```

Use `'practice'` when the module already executed and graded the attempt
itself — e.g. a remote Terraform/Ansible run with no gabarito on the EEVEE
side to compare against:

```ts
await client.submitAttempt(externalActivityId, userAssertion, {
  kind: 'practice',
  score: 0.8,
  passes: 4,
  fails: 1,
  report: 'terraform apply: 4/5 checks passed',
}, idempotencyKey);
```

See [host registration and startup](../../integrations/README.md). Current
0.2.0 source is local and unpublished under this new name. Published packages
under the previous name are untouched.
