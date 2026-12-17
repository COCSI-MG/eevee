# Independent platform package handoff

## Published releases

The 19 November 2026 releases are available on `https://npm.pkg.github.com` under
the `@cocsi-mg` scope:

| Packages | Version |
| --- | --- |
| eevee-design-tokens, eevee-platform-auth, eevee-platform-runtime, eevee-platform-extensions, eevee-platform-ui | 0.2.0 |
| eevee-file-storage, eevee-learning-module-contracts | 0.1.0 (initial release) |

All seven registry SHA-512 values match the independently validated archives.
Their source is preserved as uncommitted files in the foundation checkout and
the package-release worktree. The two package-release commits were undone and
the remote release branch rewound to `0087898a`; published versions were left
untouched. No deployment of EEVEE lateral modules is needed to consume them.
Public package visibility is
currently disabled by organization policy, so existing registry authentication
and read permissions are still required. Never commit an authentication token.

Configure the scope's registry in the consumer, then install only what it uses:

```ini
# Project .npmrc: registry routing only, no credentials.
@cocsi-mg:registry=https://npm.pkg.github.com
```

```sh
npm install @cocsi-mg/eevee-platform-auth@0.2.0
npm install @cocsi-mg/eevee-platform-runtime@0.2.0
npm install @cocsi-mg/eevee-design-tokens@0.2.0 @cocsi-mg/eevee-platform-ui@0.2.0
```

The React UI requires the consumer's React 18 or 19 peer. Import tokens CSS and
UI styles explicitly and opt into the documented theme. Authentication primitives
keep each application's accounts, repository, JWT keys and identity realm owned
by that application. The runtime package is the protocol/client abstraction;
using it does not automatically deploy a scheduler, storage service or worker.
`execution-contracts` and the newer Ninetails `learning-workspace` are local
private contracts, not part of this registry release.

## Independent validation

The eight foundation packages can be validated and handed to consumers before
any lateral module is deployed. Run the validator with Node 24 and existing
recorded development dependencies; it performs no network install, Git change,
version bump or publication.

```powershell
$env:npm_execpath = 'ABSOLUTE_PATH_TO_INSTALLED_NPM/npm-cli.js'
& 'ABSOLUTE_PATH_TO_NODE24/node.exe' scripts/validate-platform-packages.mjs
```

Add `--include-learning-workspace` only to include the optional Ninetails contract.
The validator calls the supplied npm CLI through the same Node executable and
uses `npm pack --offline --ignore-scripts`. It never invokes global `npm.cmd` or
package lifecycle scripts. Compiler and existing node:test suites run directly.

Artifacts and logs are written under `output/platform-packages/<unique-run>/`.
`validation.json` records each package's name, current version, private flag,
build/types/tests status, archive file list, actual byte size, SHA-512 integrity,
SHA-1 shasum, and the clean-consumer result. Packages without an existing test
suite are identified explicitly. The existing foundation test counts are
observed from the runner output, not assumed to equal an earlier checkpoint.

Each archive contains selected `dist`, README, an available package or root
`LICENSE`, and a derived manifest. The existing manifest license expression is
preserved. The
derived manifest removes development dependencies and scripts; runtime/optional/
peer dependencies must use distributable version specifiers. Source manifests
are unchanged. Selected source checks reject credential files, recognizable
private keys/access tokens, local state databases/logs and raw staff evidence
records; ordinary API names and synthetic signing-key examples are allowed.
These archives are suitable for local consumer handoff; the
source release workflow remains the authority for a registry release. Archives
are extracted into a fresh temporary consumer and checked with native imports,
React SSR and strict declaration checking. React peers come from the existing
platform-ui development installation, so no lateral application is required for
the clean-consumer check. Temporary consumers and npm caches are removed.

The foundation set is design-tokens, execution-contracts, file-storage,
learning-module-contracts, platform-auth, platform-extensions, platform-runtime
and platform-ui. `@eevee/execution-contracts` currently has `private: true`;
the other seven use `@cocsi-mg` and GitHub Packages publication metadata.
`@cocsi-mg/eevee-learning-workspace` is optional and also currently private.
The validator preserves these flags and never presents a private package as
registry-publishable.

Before publishing, compare each changed package with its existing published
version, choose the appropriate new immutable version, review compatibility and
peer ranges, and run required CI formatting/lint checks in addition to this
validator. Use the authorized registry workflow/credentials and grant consumer
repositories read access. Replace consumer `file:` dependencies with the actual
published versions and regenerate their lockfiles through the real registry.
Private packages require a separate explicit packaging/release decision. This
validator does not invent versions, alter package access, publish, or claim a
registry installation was verified by a local archive check.


## Local activity-contract candidate

The shared activity layer prepares learning-module-contracts0.2.0 locally. It is consumed through file dependencies in EEVEE, ESPEON and Ninetails and selected source inputs in their image builds. It has not been published. All seven previously published versions remain unchanged; publication never authorizes creating Git commits. See the implemented shared activity contract and coordinated release readiness document before selecting the next package version.
