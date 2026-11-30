# Coordinated release readiness — 25 November 2026

The release checkout is reconciled with the existing `develop` commit `3988484ca1596be468f2e9f79ad053624df42b37`. ESPEON's EEVEE integration is implemented and the current local candidate is validated. All implementation work remains uncommitted. No commit, push, package publication, live seed, database migration against an existing environment or deployment was performed.

Before reconciliation, 303 modified/deleted/untracked paths and the tracked binary diff were preserved under `../../output/release-reconciliation-20261125/preserved-worktree/`. Updated develop affected 126 paths. Four conflicts were reviewed: worker lifecycle controls versus sanitized logging; assignment experience fields versus dependency fields; reorganized seed commands versus external exercise ownership; and classroom documentation. The current branch/index was advanced to the already-existing remote commit without creating a commit or discarding the reconciled working files. Staged files remain zero.

## Fixes and preserved behavior

- ESPEON uses the EEVEE shell login, path-scoped HttpOnly module session, current host principal and class ownership/enrollment. Its sources remain in ESPEON; the main EEVEE class feed binds and launches them through the shared activity registry. Existing UUID mappings, class/activity IDs and grading ownership remain intact.
- A logged-out ESPEON deep link now redirects to shell login with its same-origin return path. Explicit authorization failures redirect; service/network failures remain retryable. Logout consistently uses the configured shell origin, waits for a successful response and shows a failure instead of pretending to finish. Host logout clears every reviewed module cookie, including independently registered exercise experiences.
- A new template-file upload failed TypeScript compilation with a Node Buffer/DOM request-body mismatch. It now sends a byte-preserving Uint8Array. Template API and runner grants reuse the shared file-storage signing implementation.
- The database/performance checks exposed missing class memberships in staff assignment details: TypeORM did not hydrate a nested query relation on the already-joined class. Staff memberships now load separately. Student details retain only their own membership; execution preparation omits memberships/history. Attempts/templates remain separate queries, preserving the bounded-query strategy. A real PostgreSQL regression test covers the full staff roster and student isolation.
- Develop's dependency support, template resource entity/migrations, Python/Pandas exercises, CSV fixtures, immutable resource snapshots and offline Python semantic tools are retained. The actual current bootstrap and Python images were exercised with a private CSV uploaded through the API.
- Develop's moved SQL/number-base curriculum was deliberately kept out of EEVEE. It remains in `learning-exercises`, with reusable SDK integration, preview/apply seeding, canonical existing records and atomic quiz callbacks. Both old and new seeder locations are checked by the source boundary guard.
- Ninetails retains the same opted-in native assignment, source snapshots and grade/history path. Its 107 tests, including staff-only evidence projections and current authorization, pass. No existing task is bulk opted into a new runtime.

## Current observed validation

| Check | Result |
| --- | --- |
| API default suite | 584 passed; 12 platform/explicit-opt-in cases skipped in this Windows run |
| Database loading integration | 8 passed against a new disposable PostgreSQL database |
| Bounded CI performance comparison | All nine operation/concurrency comparisons preserve response equivalence, with zero execution failures; two rounds, one cycle, three requests per measurement, concurrency 1/5/10; no target-calibrated latency/memory limits configured |
| Runner | 60 passed, one explicit Redis integration skipped; an initial Windows child-import timeout under concurrent suites did not recur on the complete isolated rerun |
| Main frontend | 96 passed, seven Linux storage-hook cases skipped on Windows; lint exits successfully with existing hook warnings |
| Source storage on Linux | 36 passed, one Windows-specific case skipped; includes durable leases and template snapshots |
| ESPEON | Backend 106 passed, one explicit PostgreSQL wire test skipped; frontend 20 passed, including 12 session/logout regressions; independent session audit five passed |
| Ninetails | 107 passed |
| Worker bootstrap | Five immutable-template resource, path/collision and transfer-limit tests passed |
| Python worker/editor | Two resource-path tests passed; actual offline WASM syntax/lint and Pandas semantic completion/hover/signature checks passed in the current frontend image |
| Image builds | API, runner, source storage, main frontend, ESPEON frontend, bootstrap and Python worker built locally |
| Charts/source separation | EEVEE, ESPEON and exercise charts lint/render; no extracted exercise runtime/catalog/dependency remains in EEVEE |

The assembled disposable rehearsal applied all 41 real EEVEE migrations and ran the current API/storage plus ESPEON and the external exercise app on a private network. Twenty HTTP protocol cases passed, including host cookie renewal, mixed catalog/source ownership, the same Ninetails assignment ID, quiz privacy/replays, seed preview/reentry, current role/enrollment revocation, private template upload and generic module logout. The actual bootstrap then transferred a snapshot-bound private CSV; the current Python worker read it through `eevee_resources` and Pandas. The migration check and worker roundtrip are additional cases in the report. All 11 owned rehearsal resources were removed or confirmed absent; the separate CI database container was also removed.

Current evidence, exact local image IDs, the preservation manifest and Git state are under `../../output/release-reconciliation-20261125/`. Earlier November 19/22 reports remain historical evidence. Published package archives remain unchanged.

## Release boundary

This is a locally validated candidate. The user has not authorized deployment. Target HTTPS origins, registry digests/pull access, backup/upgrade review, existing ESPEON identity mapping, real Kubernetes grading/SQL workloads, persistent-volume recovery, CNI/DNS/TLS and classroom concurrency still require target staging. Publish approved immutable images and finalize all worker image references before applying the reviewed release values. No production performance or recovery certification is inferred from the local smoke checks.
