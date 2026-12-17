# Local validation record

Validation used synthetic data on 19 November 2026. No classroom account,
production database or migration, real grading Kubernetes job or RNP deployment
was used.

| Area | Observed result |
| --- | --- |
| Shared EEVEE foundation | Eight packages build/typecheck; 51 tests pass, including React 18/19 consumers. Clean offline consumer loads the packed archives, renders React and checks strict NodeNext declarations. |
| Package release | Five existing `@cocsi-mg/eevee-` packages published at 0.2.0: design-tokens, platform-auth, platform-runtime, platform-extensions, platform-ui. Initial file-storage and learning-module-contracts published at 0.1.0. Every registry archive's SHA-512 matches the validated archive. |
| Release source | Both package-release commits were subsequently undone and the remote release branch rewound to `0087898a`. All 107 affected files were preserved uncommitted and unstaged; published versions were unchanged. |
| Package visibility | GitHub shows Public disabled by organization administrators. Packages remain private; no organization-wide policy was changed. |
| Ninetails synthetic suite | 98 tests pass: scoped lifecycle/concurrent intake/restart and expiry races; JavaScript starter/grader compatibility; durable state; CAS/snapshot/uncertain-dispatch handling; provider cryptography/metadata; HTTP authorization/CSRF; gateway tokens/header isolation/fixed launch destinations; scoped Kubernetes plans; polling waits for the actual submitted attempt; definite preview rejection permits a safe retry while uncertain delivery remains blocked. |
| Ninetails frontend | Typecheck and complete Next 15.5.29 production build pass. Shared React resolution preserves Next's server/client aliases. |
| Application image | Final image builds. A non-root/read-only/no-network fixture passes Node24/shared-package loading, SQLite startup, production HTML/catalog, private staff evidence and gateway health. |
| Actual runtime | Disposable no-network, non-root, read-only container passes bounded source transfer, traversal/symlink/FIFO/UTF-8/size rejection, Python debugpy DAP breakpoint+locals (`answer=42`), Node inspector TypeScript pause/evaluate/resume, and React/Vite HTTP transforms. |
| EEVEE API after integration | Typecheck and full suite: 505 host tests pass. Eleven Linux-only storage cases are intentionally skipped on Windows and run separately under Linux. New bridge authorization/projection coverage comprises 21 tests. |
| EEVEE frontend after integration | Typecheck and full production build; 88 host tests plus seven actual Linux storage integration tests pass. |
| File Storage API | Rebuilt service; 33 applicable Linux tests pass, including ten new editor-lease cases. One Windows-only startup case is skipped on Linux. |
| Helm | Default Ninetails chart renders zero objects. Strict lint and enabled synthetic render pass, including TLS routes, exact namespace RBAC, retained state, workspace pull-secret references, resource quota and networking. EEVEE's enabled `/ninetails` route preserves the prefix. |

Registry publication evidence is in the EEVEE checkout at
`output/platform-packages/2026-11-19T14-39-12-890Z-3ecb316f/publication.json` beside
the exact released archives, validation report and hashes. Downloaded previous
versions were compared by shipped files and runtime manifest fields before
publishing. `@eevee/execution-contracts` and the newer
`@cocsi-mg/eevee-learning-workspace` remain private local implementation contracts.

The user subsequently reiterated **never create commits**. The earlier
package-source commit `3dae69f` had already been pushed. Documentation-only
`7b020fa` remains local; its push was rejected and not retried. Neither history
was rewritten. The workspace `AGENTS.md` records the no-commit rule. All remaining
foundation/Ninetails edits are uncommitted, and Ninetails has no Git repository.

The updated EEVEE frontend also passes a full production build in the sanitized
validation copy with current auth-return/storage-lease sources and no repository
environment files. The eleven API/Linux storage integrations pass separately.

## Reproduce

With Node 24 and installed recorded dependencies:

```sh
npm run check
npm run test:runtime
helm lint deploy/helm/ninetails --strict
```

From EEVEE, set `npm_execpath` to the installed `npm-cli.js` and run
`node scripts/validate-platform-packages.mjs` for the independent offline package
check. This creates new local handoff archives; it does not publish. For Linux
storage integrations use `scripts/jest-linux-storage.cjs` with
`EEVEE_STORAGE_TEST_COMPONENT=front` or `platform-api`, a read-only repo mount,
network disabled and a `/tmp` Jest cache. The real runtime smoke removes only its
randomly named fixture container and mounts no personal project or credential.

## Limits

Synthetic provider signatures and SAIL fixtures establish verification behavior,
not detection rates across real agents. Published provider metadata was fetched;
no actual Copilot/Claude browser session was classified. Shell telemetry is
untrusted and cannot see code-server's editor or extension internals.

The local Docker driver validates the IDE path. Kubernetes manifests and adapter
tests do not prove actual RBAC, CNI enforcement, TLS/DNS, volume recovery or RNP
capacity. Enable the production chart only after isolated environment checks.
Per-session PVCs and controller SQLite state require staff-controlled backups and
an explicit retention procedure. Uncertain grading dispatch and divergent remote
revisions require reconciliation rather than automatic resubmission/overwrite.

Existing EEVEE/ESPEON dependency advisories are outside this implementation's
scope. Local checks emitted existing hook/ts-jest/deprecation warnings. The
EEVEE reconciliation record contains the original archive and retained stash.

## Browser validation and teardown

The actual code-server workbench, terminal task, React preview interaction, checkpoint, immutable synthetic test/submission and save-and-stop flow were exercised. Student access to the review page was denied; the synthetic teacher could open the authorized assignment review. No review disposition or real grade was changed. The temporary viewport was restored and created secondary tabs closed.

The loopback servers and all six owned workload/relay containers are stopped. Every source volume remains intact. The synthetic SQLite state was archived under .state/validation-demo-20261119-124903 so the next demo starts with the final runtime image. The completed workspace screenshot is saved at ../output/ninetails-workspace-validated.jpg.

