# EEVEE extensible platform: local review handoff

Cut: 2026-10-29, approximately 16:52 America/Sao_Paulo. Local implementation, not a production release.

## Workspaces and decisions

- EEVEE: `Pesquisa/eevee`, branch `feat/extensible-platform-foundation`, base `709b217ec7330e9320251fabedc5ae77dfbdcd72` from the already cached origin/develop. Original markdown branch `81a661f` preserved. No fetch, commit, push or merge.
- ESPEON: explicitly authorized clone `Pesquisa/ESPEON`, main `6d711b9d1444d5d8a698c9df5463151affffab8b`, local uncommitted changes. No overwrite or production environment copied.
- Auth implementation is shared; account stores, JWT keys, cookies and sessions remain separate. Matching numeric IDs do not represent the same person across applications.
- Execution shares the existing assignment-runner process, its WorkerService, strategy catalogue and worker images. No separate runner deployment for ESPEON. Optional ingress is disabled by default.
- Marketplace is a future product. This foundation has trusted versioned descriptors and capability/permission boundaries, not installation, payments or execution of third-party plugin code.

## Source-grounded boundary

ESPEON is React 18/Vite 6/Tailwind 4 with Express 4 ESM, Knex/Postgres and raw JWT Authorization. Its interactive SQL lab creates persistent Docker/Postgres sessions, stores connections in an in-memory session map and executes/cancels SQL over WebSocket. EEVEE uses React 19/Next 15/Tailwind 3 and finite Kubernetes worker jobs. Existing ESPEON sessions cannot be represented truthfully as batch jobs without a stateful-session or assessment-adapter decision. Existing SQL/UI/answer checking flow was preserved.

Shared libraries:

| Path | Implemented boundary |
| --- | --- |
| `packages/platform-auth` | Injected account/password/JWT ports; context-bound principals; explicit role and permission policies; no common identity database |
| `packages/platform-runtime` | Signed execution protocol v1, application-bound SDK, gateway/dispatcher and state interfaces |
| `packages/platform-extensions` | Schema/version validation, trusted registration, explicit host grants, dependency compatibility and revocation |
| `packages/platform-ui` | Actual peer-React Surface/Panel/Button/StatusMessage components, typed public contract and scoped CSS |
| `packages/design-tokens` | Framework-neutral JS/CSS tokens scoped to an explicit theme container; no global Tailwind/React migration |

Runtime path: ESPEON authenticated HTTP request -> trusted ESPEON host permission/task adapter -> signed application envelope -> optional HTTP ingress **in the existing runner** -> private BullMQ queue `platform-execution-v1` -> existing WorkerService/strategy -> existing Kubernetes worker image. Existing EEVEE queues stay private and unchanged. Applications do not receive Redis/Kubernetes credentials. Do not start an additional runner per consumer or put ESPEON result consumers on the legacy shared result queue.

## Implemented local integration

- Both EEVEE password login and ESPEON login now call the same `authenticateCredentials` implementation (ESPEON through createAuthentication). Each injects its own repository/password ports. EEVEE refresh/session lifecycle and token minting remain app-specific; there is no shared session store.
- EEVEE JWT strategy and role guard consume shared checks while preserving active-account lookup, existing EEVEE login, refresh and cookie behavior. Explicit legacy unscoped token compatibility is limited to the app's expected claim shape; separate real signing keys remain essential.
- ESPEON existing login/HTTP/WS auth use the shared implementation, retaining the legacy token response shape and 10-hour TTL. New module principals receive no ambient roles/grants from tokens or request bodies.
- ESPEON `/platform/v1` is behind its existing HTTP auth middleware. The adapter reloads permissions through an injected trusted host port and accepts only resource/module input, never browser-selected application, worker or private test templates. `/platform` is a protected metadata UI route.
- **No production permission source or SQL task loader is wired.** The existing permission management APIs are insufficient as a trust root for new privileged module grants. The default host denies new permissions; executionReady is false without both a task loader and an explicitly supplied permission authority. Enabling a flag alone cannot execute SQL batch jobs.
- Runner ingress reads opt-in configuration at module initialization; application/realm/module/operation/worker allowlists plus distinct per-app HMAC keys are required. Startup rejects key reuse between applications and unknown worker capabilities. Client-supplied application ID alone is never authorization. SDK permits trusted HTTPS, or local loopback HTTP for tests, rejects redirects and bounds request time.
- App/realm/actor/module/resource/execution scope accompanies jobs, results, events, cancellation and artifact namespace. Deterministic application/execution-derived job names and trusted labels avoid equal numeric-ID collisions. Raw user IDs are not Kubernetes labels.
- Replay and duplicate dispatch claims, atomic state transitions and atomic Redis event merges by eventId are implemented. Running cancellation remains `cancelling` on errors; strict Kubernetes cancellation uses UID precondition/Foreground deletion and explicit confirmation. Creation guards handle cancellation arriving before/after Job creation without claiming an unconfirmed stop.
- Added local file dependencies/locks and Docker COPY layout for both EEVEE services. Optional ESPEON Dockerfile uses restricted named package contexts; see ESPEON `docs/platform-packaging.md`.

## Validation evidence, 29 October

All data and keys in tests are synthetic. No real students, production submissions, database initialization or Kubernetes calls.

| Check | Observed result |
| --- | --- |
| Shared auth package | 7 node tests pass |
| Shared extension registry | 5 node tests pass |
| Runtime protocol | 24 node tests pass: signatures, cross-app/owner/resource boundaries, replay, capabilities, cancellation, module artifact namespace, concurrent event retention |
| EEVEE final auth/role/session tests | 74 tests / 7 suites pass after final credential-core integration; API typecheck/build pass |
| Runner final default suite | 11 suites / 49 tests pass; 1 opt-in integration test skipped by default. Includes scoped labels regression and 3 startup-policy checks |
| Runner typecheck/build and API build | final Nest builds pass for both services; types pass against installed BullMQ IRedisClient API; Redis Lua commands use defineCommand/runCommand, not unsupported eval/set NX overloads |
| Real HTTP/Redis/BullMQ integration | disposable no-external-network Redis, one queue/consumer, two applications, actual HTTP SDK; replay/foreign actor rejection, namespaced results/events, atomic event append and cancel-before-create race pass. Failed stop confirmation stays cancelling until the guard prevents creation; no worker started for the cancelled request. Worker/Kubernetes port is simulated |
| ESPEON platform suite | 14 node tests pass (auth, actual descriptor, Express adapter and negative permissions/scope) |
| ESPEON frontend | full Vite build in memory passes, 294 modules; explicit empty temporary envDir avoids loading repo .env. Focused lint on route/module UI passes |
| Packaging | static manifest/lock/COPY checks pass; Docker application image builds and native bcrypt runtime were not validated |
| Whitespace | git diff --check passes (CRLF conversion warnings only) |

Reproduce isolated transport test from EEVEE: `./assignment-runner/scripts/run-platform-synthetic.ps1`. Uses cached `redis:7.2-bookworm` and `ghcr.io/cocsi-mg/eevee-platform-api:latest` Node 24 image, fresh network-none Redis with tmpfs, no published ports, read-only repo mounts, cleared environment and only synthetic settings. Removes only its own random-named disposable Redis container. Test is skipped by normal runner suite unless explicitly opted in. This proves shared transport/service wiring, **not a Kubernetes worker end-to-end execution or production deployment**.

`npm run test:platform` in ESPEON/backend does not run its existing placeholder npm test or start its server. Dependencies installed from official npm registry with lifecycle scripts ignored; do not assume native bcrypt is built. Existing tracked .env values were not inspected or loaded; backend index was syntax checked, never executed.

## Integration with the four earlier upgrade fronts

Their dirty workspaces and sessions were preserved, not copied/merged:

- Storage prototype: browser CAS, recovery/consent and Linux directory durability work remain in `eevee-storage-prototype-phase1-20261029`. New envelope artifact scopes are metadata/namespaces only; not a verified shared blob store or replacement for those durability guarantees. Preserve unsent edits and consent when later connecting the two.
- Realtime: completion/listener diffs remain in `worker-completion-realtime/eevee`. Foundation changes `WorkerService.createWorkerWithInitContainer` and Kubernetes create/completion paths, so integration must preserve both optional scope/lifecycle guards and existing completion/watch cleanup. Review overlapping hunks; do not replace either version wholesale.
- Cluster: current dirty changes affect node eligibility/tests and rollout/observer artifacts, with no direct tracked-file overlap with foundation. The eligibility call signature is unchanged. Preserve strict application labels/cancellation when composing it with runner changes. Pilot/rollback remains offline, observer disabled.
- Tooling: separate eevee-tooling middleware/toolchain work is not merged here. Reconcile package/lock/Dockerfile changes deliberately. No claim that its Next middleware fix is integrated into this branch.

## Exact next steps and blockers

1. Product decision: keep current persistent SQL lab and add **batch assessment** through the shared worker, or define a versioned stateful interactive-session capability. Recommendation for incremental compatibility: preserve interactive lab and add batch assessment, but no such decision was assumed.
2. Define server-authoritative resource ownership, private task/template mapping and module permission administration. Implement `loadTask({principal,resource,input})` with explicit authorization and a trusted `permissionLookup`; the legacy writable grants endpoints must not self-authorize the new capability. Add synthetic DB/host integration tests. No account/grant migrations were performed.
3. Before activation, review app registry/key provisioning, service-private HTTPS ingress, network/RBAC policy, payload limits, fairness/quotas and resource budgets. These are not configured or deployed here.
4. Implement/review crash recovery and durable acceptance/outbox semantics. State/dispatch claims expire after 24h; gateway queue-acceptance failure reports uncertainty and preserves ID. Jobs retained in BullMQ, no pruning/reconciliation policy yet. Running process failure must not trigger blind duplicate execution. No automatic re-execution or production-ready recovery claimed.
5. Artifact descriptors currently validate signed namespace/digest/size metadata only. No shared download/upload store, byte integrity verification against blobs, persistence quota or garbage collection is implemented. Worker source stays inline/isolated under existing finite-job machinery.
6. Build optional images with restricted contexts, validate native dependencies/filesystem needs, then run synthetic Kubernetes integration in an explicitly isolated target and test real scoped creation/results/cancellation. Current tests mock Kubernetes. No deployment target was selected.
7. Integrate four-front diffs through review and re-run appropriate checks before any future merge/deploy. No commit, push, production migration, secret change, restart, monitor change or wakelock/session/energy action occurred.

## Focused review follow-up, 2026-10-29 16:32 BrasÃƒÆ’Ã‚Â­lia

Fixed three local issues with focused regressions: pending cancellation racing with dispatcher claim no longer drops the cancellation intent; an absent permission authority cannot advertise executionReady; uppercase UUIDs produce canonical lowercase Kubernetes job names. A terminal completion that wins the cancellation race is returned without deleting the completed job. Permission authority exceptions fail closed, revocation applies to read/cancel, and a host's resource denial never reaches dispatch.

Auth reuse is observable at call sites: EEVEE AuthService invokes `authenticateCredentials`, JwtStrategy invokes `assertTokenContext`, RolesGuard invokes `roleAllowed`; ESPEON login uses `createAuthentication` (same credential core), and HTTP/WS use its app-bound token/principal checks. It is not an unused package. EEVEE access-token issuance is still the legacy app-owned shape; no issuer/audience migration or production-key audit was performed. Legacy compatibility remains explicit, so actual per-app secret separation is an operational requirement, not a fact inferred from synthetic tests.

The initial token-only UI checkpoint was superseded by the reusable UI implementation below. Existing React/Next/Vite/Tailwind major versions remain separate.

Current four-front read-only check: realtime 81a661f, 14 dirty entries, intersects foundation only at KubernetesService; cluster 709b217, 11 entries, no direct tracked overlap; tooling 5c4c18e, 873 entries (including extensive formatting), intersects 7 tracked paths: runner package.json/KubernetesService and API package.json/AuthService/RolesGuard/JwtStrategy/spec; storage c104828 detached, 15 entries, no direct tracked overlap. These are Git status counts, not completed features. No edits were made in those four workspaces during this review.

Correction to earlier generic compatibility wording: cluster's current dirty changes do not edit KubernetesService/interfaces directly. Its `eligibleNodeAffinity` implementation adds pressure/resources/per-node freshness checks while keeping the same call signature, so the existing foundation caller remains source-compatible. Realtime replaces createAndWaitForJobCompletion with watch/fallback logic; foundation adds its afterCreate guard inside createJob and strict cancellation separately. These must coexist when reviewed together, and combined execution tests have not run. Tooling's overlapping auth/package files must retain both credential-core calls/new dependencies and its lint/format configuration. Storage consent/CAS/durability are not connected to the new artifact metadata protocol.

Physical deployment remains unproven: actual local HTTP+Redis+BullMQ transport uses one consumer and a simulated WorkerService port. Static Nest module wiring imports the existing exported WorkerService. No actual Kubernetes worker was created and no second application was deployed to the production runner. SQL mode selection is still pending; no choice was made during review.

Final review additions: job identity now uses `ep-` plus 60 hex characters of a SHA-256 digest of protocol/application/canonical execution UUID (63 DNS-safe characters), replacing the earlier short app hash. Full scope remains in trusted labels/state. Registered sibling modules cannot read/cancel each other's execution or attach sibling artifact metadata; regressions pass. ESPEON checks active module handles after awaited permission lookup and again at dispatch, and reauthorizes after awaited task preparation. Revocation during that preparation prevents dispatch; disabled/revoked modules no longer advertise readiness. These checks cannot retroactively stop already accepted jobs; cancellation remains a separate scoped operation.

Final review evidence replaces earlier counts: shared auth 7, protocol 24, ESPEON 14, EEVEE auth 74 tests passed. Final EEVEE auth run was after credential-core integration, with API typecheck/build and focused lint passing. ESLint used the checkout's existing legacy configuration via process-only ESLINT_USE_FLAT_CONFIG=false; no persistent config changed. Package distribution is still private file dependencies; registry release/provenance and larger component coverage remain future requirements, not completed marketplace features.

## Reusable UI foundation completed locally, 29 October approximately 16:52 BrasÃ­lia

`packages/platform-ui` now provides genuine reusable Surface, Panel, Button and StatusMessage components, TypeScript declarations and opt-in CSS using `design-tokens`. React is a peer (18.3/19), not a bundled runtime; no Next/Vite/Tailwind/router/auth dependency. Shapes derive from the actual EEVEE card/button and ESPEON alert patterns. Surface inherits host typography; Panel exposes named headings/description/footer with unique IDs; Button uses native keyboard/form/disabled/loading behavior and visible focus; StatusMessage exposes appropriate status/alert semantics and optional host retry content. Four additional scoped tokens cover on-accent, disabled surface and error/success indicators. No app-wide reset, palette or identity replacement.

ESPEON `FoundationModuleCards` is now a thin host-content/layout adapter importing shared Surface/Panel/StatusMessage. The one-off card styling was removed. Its protected route and existing SQL behavior remain unchanged, with no activation buttons or false API/worker state. Consumer package/lock files add the local UI package; Vite explicitly deduplicates react/react-dom.

Validation on the final UI source:

- `packages/platform-ui: npm test`: 5 checks pass, covering actual React 18.3.1 and 19.1.0 SSR, strict declarations against each app's React types, style scoping and client boundary.
- `npm run test:browser`: 3 checks pass using fresh headless Chrome instances and ephemeral loopback fixtures. Both React runtimes verify Enter/Space, tab exclusion of disabled/loading controls, visible focus, error/loading/success and retry transitions. Axe finds zero selected WCAG A/AA rule violations in tested states. This is not a full conformance or assistive-technology audit.
- Third browser check compiles the **actual ESPEON adapter** with its Vite configuration, verifies React module paths all come from ESPEON's runtime, renders shared elements and passes axe. Fixture has no auth/SQL/backend calls and blocks external requests.
- Actual full ESPEON frontend Vite build passes in memory, 296 modules, with an empty temporary envDir. Library ESLint and consumer focused ESLint pass. Public types are verified in both React versions. Existing EEVEE Next pages were not rewritten; a Next application build/adoption of this package is not claimed.
- Test tooling is package-local and lockfile-recorded; official npm installs ignored lifecycle scripts. ESLint 9.39.4 matches the API's installed version and passes, but npm reports that line deprecated; migration to the newer Node/ESLint toolchain belongs to the existing tooling front rather than a silent cross-workspace change.

See `packages/platform-ui/README.md` for API, composition, scoped theming and reproducible commands. This completes a small design-system **component foundation**, not a full catalog, marketplace UI, shared app shell, publishing pipeline or production rollout. SQL mode, trusted production permission authority, task ownership adapter and activation remain pending. No production changes, push/deploy, other-workspace edits or session/energy/wakelock actions.
