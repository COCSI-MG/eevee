# Coordinated release readiness — 19 November 2026

**Historical November 19 candidate. The November 22 external-exercise extraction changes its source and requires new images/rehearsal; this report does not validate that extraction. Deployment remains paused by user instruction.**

EEVEE, ESPEON and Ninetails now share an implemented activity layer. The source is uncommitted, and no packages/images were published or cluster resources deployed during this implementation. Existing published artifacts were checked against their saved SHA256 baseline: all eight files are unchanged. Git HEADs remain EEVEE `0087898a` and ESPEON `6d711b9`.

The earlier not-ready audit is retained in the workspace at `output/single-release-audit-20261119/readiness-before-implementation.md`. It describes the pre-implementation state, not this candidate.

## Implemented release fixes

- One class activity catalog now includes native worker assignments, native SQL/number-base/unit practices, quizzes and reviewed module providers. Providers and experiences use the same versioned SDK envelope and generic renderer. A third synthetic provider/schema/experience works without frontend or controller branches for its module.
- Teachers can bind authorized ESPEON SQL sources to a class and select compatible assignment experiences. Ninetails requires per-assignment opt-in and opens the same assignment, files, snapshot, attempts and grading path. Existing tasks default to the EEVEE editor.
- Public activity and Ninetails HTTP responses rebuild explicit allowlists. Staff detection/review evidence, SQL answer keys, runtime credentials and private internals remain outside student envelopes.
- ESPEON now revalidates the current host principal and class activity on HTTP/WS operations, binds UUID identities explicitly, retires standalone registration in platform mode, scopes reports, confines uploads and denies foreign resource edits. Browser bodies cannot supply answer keys, actors or grades. Question edits target an owned immutable UUID rather than a global mutable name.
- SQL labs use an isolated stateful runtime with separate restricted PostgreSQL roles, retained volumes/credentials, current-owner checks, admission/deadline limits, bounded PostgreSQL wire frames/results, cancellation, atomic dump import/recovery and concurrency-safe cleanup. Kubernetes resources live in a dedicated namespace with confined RBAC, network policy, quota and persistent upload storage.
- SQL assessment caches an exact submission result under transaction/advisory locks before host progress delivery. Retrying an uncertain host acknowledgement does not repeat student SQL. Distinct answers serialize completion aggregation. SQL practice stays ungraded; native worker/quiz grading is preserved.
- An additive legacy-foundation bridge repairs the missing historical columns/enums before later migrations. A separate runtime migration entry point reads mounted environment only, without local `.env`, schema synchronization or development-only runtime imports.
- Dependency updates remove the deprecated Kubernetes client, fix high/critical production advisory matches and lock approved workspace tools. Actual image smokes also caught/fixed missing Nest JWT injection, shared-package Docker layout, malformed SQL schema and a frontend startup that attempted a runtime TypeScript install.
- The shared feed preserves Markdown instructions, progress, score visibility, history/interview/answer-key actions and periodic refresh. The frontend CI builds the shared activity SDK from source.

## Observed validation

Evidence is under `output/single-release-implementation-20261119/` in the workspace. These checks used synthetic data and disposable resources, never real accounts or databases.

| Check | Result |
| --- | --- |
| Shared SDK | 22 tests pass; strict public projections and arbitrary reviewed provider support; formatting check passes. |
| EEVEE API | 536 default tests pass across 56 suites; 11 Linux source-storage tests pass separately; TypeScript/Nest build passes. |
| EEVEE frontend | 98 tests pass; typecheck and production image build pass; 7 real Linux source-storage tests pass separately. Generic mixed-feed/teacher binding tests pass. |
| Assignment runner | 56 default tests pass; typecheck/Nest build and real official-client offline/compiled-adapter tests pass. Real isolated HTTP/Redis/BullMQ integration passes with replay, cancellation, owner and event-retention checks. |
| ESPEON | 106 default platform/runtime tests pass; 8 frontend tests pass; Vite build and lint pass (10 existing warnings, no errors); all 126 backend JavaScript source files pass syntax checks. |
| SQL runtime | 24 injectable cases plus eight real PostgreSQL check groups pass, including restricted roles, COPY/SQL import, retained data, backend restart, crash recovery, cancellation and cross-owner isolation. Real candidate wire/deadline tests pass. |
| Ninetails | Shared build, strict typecheck, 107 tests and production Next build pass. Current nonroot/read-only application image starts SQLite and serves synthetic catalog/HTML while denying student staff-evidence access. |
| Code-server workspace | Pinned, locked workspace image passes no-network source roundtrip/conflict/path tests, Python DAP breakpoints, Node inspector/TypeScript and React/Vite compilation. |
| Database migrations | 38 real migrations apply on fresh PostgreSQL16. Populated synthetic legacy upgrade preserves grades, sources, enrollment/template data and existing timestamps. No fatal runtime table/column gaps; remaining entity-DDL differences are documented in the rehearsal. |
| Coordinated candidate | 13 checks pass: actual API/ESPEON boot, native catalog5→mixed6, teacher UUID source binding, public SQL/quiz privacy, registered launches, same-ID Ninetails opt-in, ownership, mixed-case browse denial and immediate membership/role revocation. All seven owned resources cleaned. |
| Packaging/configuration | Eight local runtime/application images build. Helm charts lint/render, including isolated SQL runtime resources. Final image IDs and selected source hashes are recorded in `candidate-manifest.json` and `candidate-source-hashes.json`. |
| Published artifacts/Git | Eight published artifact hashes unchanged; existing Git HEADs unchanged; no commit, branch creation, package publication, image push or deployment. |

Opt-in Windows-incompatible storage tests are counted in the separate Linux runs. The normal runner suite skips its real transport fixture, which was executed separately. ESPEON's real wire test similarly requires a fresh marked PostgreSQL fixture and was run separately. No skipped integration is described as a default-suite pass.

## Dependency findings

The final npm advisory query covers production lockfile versions for all seven application components plus the approved workspace tools: **zero high/critical matches**. Five moderate package instances remain: TypeORM's `glob@10.5.0` / `minimatch@9.0.9` in API and runner, plus MSAL's `uuid@8.3.2` in API.

These are retained compatible upstream dependency trees, not a claim of zero advisories. TypeORM uses fixed server-owned entity/migration globs through `glob.sync`, without a user glob or abort-signal traversal boundary. The UUID advisory concerns caller-supplied output buffers for v3/v5/v6; the MSAL identifier path does not expose those buffer APIs to requests. Review future upstream fixes; do not force incompatible majors merely to suppress an audit count. Exact installed paths, affected ranges and advisory URLs are in `advisory-bulk-summary.json`.

## Operational gates before production

This is a locally validated candidate, not an approved production deployment. Finalize actual target namespaces, origins, existing Secrets, metadata DBs, retained upload paths, storage classes, Ninetails gateway/TLS/CNI destinations and registry digests as one release. Review production migration inventory, backups and explicit legacy identity/dump-path mappings before migration Jobs run.

A target staging deployment still needs shared-origin login/refresh/logout, enrollment/teacher changes, one real grading Job with the same source/snapshot/attempt through both editors, live SQL WS cancellation, CNI isolation, PVC/node recovery, wildcard DNS/TLS and classroom load. No real Kubernetes SQL pod, grading Job, production migration or provider account was exercised in this no-deploy task.

Use the workspace's `infrastructure/release/README.md` and the [implemented activity contract](shared-activity-catalog.md). Retain all uncommitted work and the earlier foundation backup until the user decides how to create/review the eventual release history.
