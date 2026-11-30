# ESPEON module chart

This chart deploys the ESPEON frontend and backend as an independently released
EEVEE platform module. It intentionally has no public Ingress: the EEVEE chart
is the only route concentrator and forwards `/modules/espeon/` to the Services
created here.

Before installing, provision both existing Secrets in the target namespace:

- `espeon-secrets`, containing `MAIN_db_password`.
- `eevee-platform-module-sessions`, containing the high-entropy `espeon` key.

The latter must be the same key configured by the EEVEE chart. It signs only
short-lived `aud=espeon` module-session cookies and is not either application's
normal JWT secret. Install this chart before enabling `platformModules.espeon`
and `PLATFORM_MODULES_ENABLED=espeon` in the EEVEE chart.

The pre-install/upgrade Job creates the `platform_identity` binding table. It
never maps legacy ESPEON users by matching e-mail. New EEVEE subjects receive a
non-loginable ESPEON profile; existing legacy accounts require an explicit,
reviewed identity-binding migration before their data is accessible.

To bind a reviewed legacy account, run the migration image once with both
`PLATFORM_IDENTITY_LINK_SUBJECT=eevee:<EEVEE numeric user id>` and
`PLATFORM_IDENTITY_LINK_USER_ID=<existing ESPEON UUID>`. The command refuses
to overwrite an existing binding or infer one from an e-mail address.

The coordinated overlay additionally requires the matching independent
`eevee-learning-module-credentials/espeon` service credential, activity host URL,
HTTPS public origin, retained upload PVC and isolated SQL runtime namespace/RBAC.
The migration now creates missing main, identity and runtime tables without
seeding or merging accounts. See the workspace's
`infrastructure/release/README.md` and backend
`source/platform/sql-runtime/README.md` for configuration and retention rules.
