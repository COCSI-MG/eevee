# Shared activity layer

Implemented locally for the coordinated EEVEE / ESPEON / Ninetails release, with external exercise extraction on 22 November 2026. Source remains uncommitted. The integration-module 0.2.0 source is consumed through local file dependencies and image builds; it has not been published. Previously published archives remain unchanged.

## One activity, multiple experiences

Module authors now use only the seven-field [integration manifest](../packages/integration-module/README.md).
Provider/experience objects discussed below are generated host internals, not
configuration an integrating application must write.

The student class page renders one authorized activity catalog. Programming assignments, canonical practice/quiz records and reviewed remote providers use the same summary and launch contract. SQL, number-base/unit exercise implementation and curriculum now live in the independent `learning-exercises` project. Existing assessment records retain their stable `{providerId, activityId}` references, class links and attempts; they are not copied into another assignment or grade table.

```mermaid
flowchart LR
  A[Worker assignments] --> C[EEVEE activity registry]
  L[Canonical practice and quiz records] --> C
  P[Reviewed remote providers] --> C
  C --> F[One class activity feed]
  C --> E[EEVEE programming editor]
  C --> X[External exercise experience]
  C --> N[Ninetails workspace]
  C --> S[ESPEON SQL lab]
```

Providers supply authorized content; experiences open existing activities according to capabilities and teacher policy. The native assignment's ID, class, deadline, source scope, attempt counter, storage grants, immutable snapshots and grading path remain the same when opened through Ninetails. Ninetails requires explicit assignment opt-in in `allowedExperiences`; existing assignments default to the classic EEVEE experience. Unsupported worker profiles do not receive a Ninetails action.

ESPEON lists are reusable content sources. A teacher selects an authorized source in the class management page; EEVEE creates a class binding with visibility and dates. The source remains in ESPEON, while current class authority and progress remain in EEVEE. SQL practice is explicitly ungraded; a module cannot submit a browser-supplied score into the canonical grade book.

## Extension contract

The SDK exports `ActivityProvider`, `ActivityExperience`, `ActivityRegistry`, strict public summary/context/outcome projectors, a bounded public-content schema compiler and `createIntegrationModuleClient`. The host implements both native providers through this registry. The class frontend renders the common summary/actions and contains no provider-specific rendering branches.

Register a new reviewed module through `PLATFORM_MODULE_DEFINITIONS_JSON`, enable its ID, mount its session/service credentials, and add an `ACTIVITY_PROVIDERS_JSON` manifest. Manifests declare provider/module IDs, endpoint, service credential environment-variable name, versioned content schema and experience route/capabilities. New public schemas require a reviewed allowlist schema. Never put credentials in a manifest, browser configuration or task content.

For an external renderer of existing activities, register `ACTIVITY_EXPERIENCES_JSON` independently of providers. Explicit provider IDs, capability alternatives, authoring scope and route templates allow the host to render generic launch/management links. `learning-exercises` uses the shared SDK assessment port for authoring, seed reconciliation, quiz submissions and history. It has no host-source imports or database credential. Canonical mappings preserve IDs and teacher changes; UUID receipts preserve a single grade across uncertain callback retries. Reviewed `allowClosedView` keeps released exercise feedback reachable after deadlines while the assessment service still rejects new submissions. See `external-exercises.md`.

The generic remote protocol is:

- `GET catalog`: authorized teacher/admin source IDs, titles and descriptions.
- `GET activities/:externalId/context`: public content only.
- Host `POST /v1/activity-integration/v1/principal`: revalidate the current account and role.
- Host `POST .../context`: reauthorize a reference/class under the module's registered scope.
- Host `POST .../progress`: idempotent, practice-only progress acknowledgement.

Server requests carry an independent workload credential and a short-lived audience-bound module assertion. HTTPS is required outside qualified cluster `.svc` endpoints. The hybrid local profile explicitly permits loopback HTTP with `ENV=local`, non-production `NODE_ENV` and `ACTIVITY_ALLOW_LOCAL_HTTP=true`; module SDK clients must also opt in. Requests have deadlines and response-size bounds, reject redirects, and return no-store responses. Browser IDs, cookies or role fields never replace current host authorization. See [integration onboarding](integration-onboarding.md) for the exact ID/configuration mapping.

EEVEE's authenticated API under `/v1/platform/activities` supplies catalog, provider/experience metadata, teacher source selection/bindings, context, launch and native attempt history. Existing direct assignment and native-learning routes remain available. Native grading continues through its existing services rather than the practice progress endpoint.

## Privacy and failure behavior

Public envelopes are rebuilt from explicit allowlists, including nested content. Unknown schemas fail closed. Staff detection evidence, private review data, grader configuration, credentials and SQL answer keys stay out of student responses and SDK envelopes. ESPEON reads answer keys from its server database during assessment; the browser submits only exercise ID, query and operation ID.

Current membership, teacher responsibility, account role, availability and allowed experience are checked again on context/launch. ESPEON rechecks both the current principal and lab authority for each HTTP/WS operation. Provider failures produce an unavailable/retry response rather than a zero grade. SQL runtime cleanup stops only owned workloads and retains student data for explicit resume.

## Validation

Host/controller/SDK tests include a third synthetic provider with a new reviewed content schema and experience, class/actor mismatch, unavailable providers, stale roles, malformed bodies and grade spoofing. Shared frontend tests render mixed providers without special cases and exercise generic teacher binding. Ninetails tests cover the migrated generic host and staff-only evidence projections. SQL runtime tests include real disposable PostgreSQL, restricted roles, bounded wire results, retained data, restart/crash recovery and concurrent cleanup.

See `single-release-readiness-20261125.md` and `../infrastructure/release/README.md` for current validation and operational release gates. The November 19/22 reports remain historical evidence. Local tests do not establish target-cluster CNI, PVC, DNS/TLS or classroom-load behavior.
