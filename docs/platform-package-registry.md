# Platform packages: GitHub Packages release

The publishable packages use the confirmed EEVEE owner scope:
`@cocsi-mg/eevee-platform-auth`, `@cocsi-mg/eevee-platform-runtime`,
`@cocsi-mg/eevee-platform-extensions`, `@cocsi-mg/eevee-design-tokens`, and
`@cocsi-mg/eevee-platform-ui`.

`@eevee` is not used because the EEVEE remote is `COCSI-MG/eevee`. ESPEON's
configured remote is `profdiegocbcastro/ESPEON`, so package access must be
granted explicitly in GitHub Packages or supplied with a narrowly-scoped
read-only package token. Local folders do not establish package access.

## Consumer setup

The ESPEON repository maps `@cocsi-mg` to GitHub Packages in its committed
`.npmrc`, without credentials. CI must provide an approved read-only token as
`NODE_AUTH_TOKEN`; developers authenticate through their own npm credential
store. After the first approved package publication, run `npm install` in the
ESPEON backend and frontend to obtain registry-generated lockfile metadata.
Those lockfiles are intentionally not fabricated before a real package exists.

## Release and rollback

Review compatibility, bump exactly one package version, run its tests and
`npm pack --dry-run`, then publish from an approved workflow with only
`contents: read` and `packages: write`. No token belongs in `.npmrc`.
Published versions are immutable; rollback pins ESPEON to a prior published
semver version and regenerates its lockfile.
