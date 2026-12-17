# Foundation reconciliation for Ninetails

The existing `feat/extensible-platform-foundation` checkout was advanced from
`27eb55ce` to live `origin/develop` at `0087898a` on 19 November 2026. No new Git
branch, commit, push, deployment, database migration or production operation was
performed. Other worktrees and ESPEON were preserved.

This describes the initial reconciliation. The user subsequently authorized an
independent shared-package release: commit `3dae69f` on
`release/platform-packages-0.2-20261119` was created in a separate worktree and
pushed. Five existing packages were published at 0.2.0, plus initial file-storage
and learning-module-contracts at 0.1.0. Registry SHA-512 hashes match the validated
archives. Organization policy disables public package visibility, so the packages
remain private. The working foundation checkout and its retained stash were not
committed, switched or overwritten by the release worktree.

Subsequently, at the user's request, both release commits were undone locally
and the remote release branch was rewound to `0087898a`. All 107 affected files
were preserved byte-for-byte as unstaged/uncommitted files. Published package
versions were not changed. Never create commits for further work in this workspace.

The 169 changed/untracked source paths were archived before reconciliation in
`../output/ninetails-reconciliation-20261119-012605/local-foundation.zip`, with a
manifest beside it. Git also retains the original working tree in the stash
named `Preserve local platform foundation before Ninetails reconciliation
2026-11-19`. Keep this stash while the foundation remains under review; the user
requires all changes to remain uncommitted.

The fast-forward and stash application required two conflict resolutions:
login and AuthProvider now retain both class invitations and module return
navigation. The modules page uses the current Platform API client. Radix Alert
Dialog was aligned with Dialog 1.1.15, removing duplicate dismissable-layer
state that left pointer events blocked when nested dialogs closed. The existing
regression passes. The expired-grant fixture issues a valid grant against a past
clock instead of asking the stricter issuer for a negative lifetime.

Shared-library copies and build order were repaired in the API, runner and
storage Dockerfiles, Makefile and component CI workflows. Linux integration
configs explicitly resolve the source packages instead of Windows junctions.
Windows deliberately skips the real Linux-only storage fixture; those cases
were actually executed in disposable Linux containers with synthetic data.

## Observed validation

| Check | Result |
| --- | --- |
| All 8 existing shared packages | Builds pass; 51 tests pass across the 7 test-bearing packages |
| Platform API | Typecheck/build pass; 481 host tests plus 11 real Linux storage integration tests pass |
| Assignment Runner | Typecheck/build pass; 50 default tests pass; opt-in shared transport smoke also passes |
| Frontend | Typecheck and complete Next production build pass; 88 host tests plus 7 real Linux storage integration tests pass |
| File Storage API | 23 Linux tests pass; 1 Windows-only case skipped |
| API, runner, storage Docker images | All three build successfully |
| Image runtime checks | API/runner shared package loading and native bcrypt pass; unprivileged storage HTTP health returns 200 |
| Shared transport | Actual isolated HTTP/Redis/BullMQ, one consumer for two applications, replay and ownership rejection, event retention pass |

The Next build used a sanitized source copy without repository environment
files. It emitted existing hook-dependency warnings. Image installation reports
existing dependency advisories; this reconciliation does not constitute a full
dependency-security remediation. No actual Kubernetes grading job, production
database, classroom account or live RNP workload was used. The worker port in
the shared transport smoke is synthetic.

Reproduce storage integrations through `scripts/jest-linux-storage.cjs` with
`EEVEE_STORAGE_TEST_COMPONENT=platform-api` or `front` inside Linux; use a
read-only repo mount, `/tmp` cache and no external network. Shared transport is
reproduced by `assignment-runner/scripts/run-platform-synthetic.ps1` and removes
only its own disposable Redis container.

## Subsequent Ninetails integration checks

The new API bridge uses current-account JWT and existing class access policy for
catalog/context/own attempts and staff management. Logout clears the Ninetails
module cookie. Safe return navigation accepts the reviewed `/ninetails` prefix.
Storage now enforces durable bounded editor leases alongside revision CAS;
updated EEVEE writes acquire their own lease and release it best-effort on exit.

After these changes the API typecheck/full host suite passes 505 cases; its 11
Linux storage cases run separately. Frontend typecheck/88 host tests and seven
actual Linux storage integrations pass. Rebuilt File Storage API passes 33 Linux
cases, including ten cross-editor lease tests. The independent package handoff
passes all eight builds/types, 51 tests, archive-content/integrity checks and a
clean offline consumer; formatting and the two package linters pass.

Ninetails' own implementation and validation record live in the sibling
`../ninetails`. Its module-specific source/evidence was not included in the
independent package release. No Ninetails Git repository or production deployment
was created.
