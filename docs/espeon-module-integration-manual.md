# EEVEE–ESPEON integration manual

This is the runbook for operating ESPEON as an EEVEE route-based micro
front-end. It covers the reviewed `espeon` module only; the SQL-practice and
architecture-form entries in the EEVEE registry are **planned** boundaries,
not deployable modules.

For the architectural/security contract, see
[platform-module-contract.md](platform-module-contract.md). ESPEON's source
manifest is `ESPEON/module.manifest.json` in the sibling workspace project.

## Coordinated release update

For the 19 November candidate, merge the settings in the workspace's `infrastructure/release/README.md` and overlays before using the historical route/session examples below. They are not a complete standalone rollout recipe. The current backend also requires an independent activity workload credential, the qualified activity host URL, current-principal validation, main/identity/runtime schema migrations, retained uploads and the isolated SQL runtime namespace/RBAC/network policy. No deployment was performed while preparing this candidate. The [shared activity contract](shared-activity-catalog.md) is the preferred extension boundary.

## Route layout

EEVEE is the only public entrypoint. When ESPEON is enabled, its gateway routes
are:

| Public path | Destination | Purpose |
| --- | --- | --- |
| `/modules/espeon/` | `espeon-frontend-service` | ESPEON Vite application |
| `/modules/espeon/api/` | `espeon-backend-service:3000` | ESPEON HTTP API and health check |
| `/modules/espeon/ws/` | `espeon-backend-service:3001` | SQL-lab WebSocket |
| `/api/v1/platform/modules/espeon/session` | EEVEE Platform API | Mints a scoped ESPEON session |

EEVEE's `eevee_auth` and refresh cookies remain EEVEE-only. After validating
them, the Platform API creates the HttpOnly `eevee_module_espeon` cookie scoped
to `/modules/espeon/`. It is signed with a **separate** secret, uses
`iss=eevee-platform`, `aud=espeon`, and expires after the configured module
session lifetime (default 600 seconds; accepted range 60–900 seconds).

The ESPEON UI renews this cookie before it expires, refreshes the EEVEE session
when possible, and reconnects the SQL WebSocket after a rotation. Do not share
EEVEE's `JWT_SECRET` with ESPEON or expose either secret to a browser.

## Before enabling

1. Publish the image versions intended for both ESPEON workloads:
   `ghcr.io/cocsi-mg/espeon-frontend` and
   `ghcr.io/cocsi-mg/espeon-backend`.
2. Confirm the ESPEON database connection values and the existing
   `espeon-secrets` Secret containing `MAIN_db_password`.
3. Confirm the target namespace can pull the two images through `ghcr-auth`.
4. Choose a high-entropy module-session key. It is a shared key **only**
   between the EEVEE Platform API and ESPEON backend.

Set the variables used in the examples:

```bash
NAMESPACE=eevee-cefetrj
EEVEE_RELEASE=eevee
ESPEON_RELEASE=espeon
EEVEE_CHART=eevee/infrastructure/helm/eevee
ESPEON_CHART=ESPEON/infrastructure/helm/espeon
```

Create the shared Secret once, in the same namespace as both releases. Do not
commit the generated value or add it to Helm values files.

```bash
kubectl -n "$NAMESPACE" create secret generic eevee-platform-module-sessions \
  --from-literal=espeon="$(openssl rand -base64 48)"
```

If it already exists, inspect the key name rather than recreating it:

```bash
kubectl -n "$NAMESPACE" get secret eevee-platform-module-sessions \
  -o jsonpath='{.data.espeon}' >/dev/null && echo 'espeon key is present'
```

## Deployment order

Deploy ESPEON first. Its Helm pre-install/pre-upgrade Job creates the
`platform_identity` table before the backend starts. EEVEE must not advertise
a route until that release is healthy.

Create an operator-owned ESPEON values file outside source control, for
example `espeon-prod-values.yaml`:

```yaml
frontend:
  image: ghcr.io/cocsi-mg/espeon-frontend:<immutable-tag>
backend:
  image: ghcr.io/cocsi-mg/espeon-backend:<immutable-tag>
  database:
    host: <postgres-host>
    port: "5432"
    name: <espeon-database>
    user: <espeon-database-user>
    secretName: espeon-secrets
    passwordKey: MAIN_db_password
  platformSession:
    issuer: eevee-platform
    existingSecret: eevee-platform-module-sessions
    secretKey: espeon
```

Install or upgrade ESPEON:

```bash
helm upgrade --install "$ESPEON_RELEASE" "$ESPEON_CHART" \
  --namespace "$NAMESPACE" --create-namespace \
  -f espeon-prod-values.yaml
kubectl -n "$NAMESPACE" rollout status deployment/espeon-backend
kubectl -n "$NAMESPACE" rollout status deployment/espeon-frontend
kubectl -n "$NAMESPACE" get jobs --sort-by=.metadata.creationTimestamp
```

Then add the following to EEVEE's approved release values file, preserving all
other production settings:

```yaml
config:
  PLATFORM_MODULES_ENABLED: espeon
  PLATFORM_MODULE_SESSION_ISSUER: eevee-platform
  PLATFORM_MODULE_SESSION_TTL_SECONDS: "600"
platformModules:
  espeon:
    enabled: true
    sessionSecret:
      name: eevee-platform-module-sessions
      key: espeon
```

Apply that EEVEE release configuration:

```bash
helm upgrade --install "$EEVEE_RELEASE" "$EEVEE_CHART" \
  --namespace "$NAMESPACE" \
  -f eevee-prod-values.yaml
kubectl -n "$NAMESPACE" rollout status deployment/platform-api-deployment
kubectl -n "$NAMESPACE" rollout status deployment/eevee-entrypoint-gateway
```

The two controls are intentionally separate: `platformModules.espeon.enabled`
opens the gateway route and mounts the secret; `PLATFORM_MODULES_ENABLED=espeon`
lets the Platform API list the module and mint its cookie. Both must be enabled.

## Identity migration and legacy accounts

On first EEVEE entry, a user with no matching legacy ESPEON e-mail account gets
a non-loginable ESPEON profile and a row in `platform_identity`. Matching an
existing ESPEON account by e-mail is deliberately refused with a conflict; an
operator must review and bind it explicitly.

Use the EEVEE numeric user ID to form `eevee:<id>` and obtain the existing
ESPEON UUID from the ESPEON `users` table. Run a one-off Job with the ESPEON
backend image and the same database environment as the chart's migration Job:

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: espeon-link-reviewed-identity
spec:
  backoffLimit: 0
  template:
    spec:
      restartPolicy: Never
      imagePullSecrets:
        - name: ghcr-auth
      containers:
        - name: link
          image: ghcr.io/cocsi-mg/espeon-backend:<immutable-tag>
          command: [node, source/platform/identity-migration.js]
          env:
            - name: MAIN_db_host
              value: <postgres-host>
            - name: MAIN_db_port
              value: "5432"
            - name: MAIN_db_database
              value: <espeon-database>
            - name: MAIN_db_user
              value: <espeon-database-user>
            - name: MAIN_db_password
              valueFrom:
                secretKeyRef:
                  name: espeon-secrets
                  key: MAIN_db_password
            - name: PLATFORM_IDENTITY_LINK_SUBJECT
              value: "eevee:<EEVEE-numeric-user-id>"
            - name: PLATFORM_IDENTITY_LINK_USER_ID
              value: "<existing-ESPEON-UUID>"
```

Apply it only after review, then inspect its logs and remove the completed Job.
The migration is idempotent for the same mapping and refuses to overwrite a
different mapping.

```bash
kubectl -n "$NAMESPACE" apply -f reviewed-espeon-identity-link.yaml
kubectl -n "$NAMESPACE" wait --for=condition=complete \
  job/espeon-link-reviewed-identity --timeout=120s
kubectl -n "$NAMESPACE" logs job/espeon-link-reviewed-identity
kubectl -n "$NAMESPACE" delete -f reviewed-espeon-identity-link.yaml
```

## Smoke checks

Run these after every first enablement and after changes to routing, secrets, or
the ESPEON release:

```bash
kubectl -n "$NAMESPACE" get pods,svc
kubectl -n "$NAMESPACE" get endpoints espeon-frontend-service espeon-backend-service
helm status "$ESPEON_RELEASE" -n "$NAMESPACE"
helm status "$EEVEE_RELEASE" -n "$NAMESPACE"
```

From the public EEVEE origin, the health route must report platform auth:

```bash
curl -fsS https://<eevee-host>/modules/espeon/api/healthz
# expected: {"status":"ok","module":"espeon","platformAuth":true}
```

In a browser, sign in through EEVEE, open `/modules`, and choose **Laboratório
SQL**. Verify that it opens `/modules/espeon/` without an ESPEON login screen,
loads an exercise, and opens the SQL lab. The browser must receive the
HttpOnly, path-scoped `eevee_module_espeon` cookie after the module loads; it
must not be readable by JavaScript. Let the page remain open beyond a module
session lifetime and verify the WebSocket reconnects rather than leaving the
lab signed out.

## Disable, rollback, and secret rotation

To remove ESPEON from the EEVEE shell, deploy an EEVEE values update with both
controls disabled:

```yaml
config:
  PLATFORM_MODULES_ENABLED: ""
platformModules:
  espeon:
    enabled: false
```

Wait for the Platform API and entrypoint rollouts before removing or rolling
back ESPEON. Existing scoped cookies expire quickly and cannot be used once the
gateway route is absent.

For an ESPEON-only rollback, first hide the EEVEE route as above if the prior
ESPEON release is unsafe, then use Helm history to select the known-good ESPEON
revision:

```bash
helm history "$ESPEON_RELEASE" -n "$NAMESPACE"
helm rollback "$ESPEON_RELEASE" <revision> -n "$NAMESPACE"
```

The identity schema and account bindings are data migrations; Helm rollback or
uninstall does not remove them. Do not delete `platform_identity` to roll back
an application release.

To rotate the shared module-session key, update its `espeon` value out of band,
then restart both verifiers. This invalidates outstanding ESPEON module cookies
and users receive a replacement through EEVEE on the next request.

```bash
kubectl -n "$NAMESPACE" rollout restart deployment/platform-api-deployment \
  deployment/espeon-backend
kubectl -n "$NAMESPACE" rollout status deployment/platform-api-deployment
kubectl -n "$NAMESPACE" rollout status deployment/espeon-backend
```

## Troubleshooting

| Symptom | Check / action |
| --- | --- |
| `/modules/espeon/` returns 404 or EEVEE UI | Confirm `platformModules.espeon.enabled=true`, then inspect `eevee-entrypoint-gateway` rollout and rendered gateway ConfigMap. |
| Module is absent from `/modules` | Confirm both flags are enabled and Platform API was restarted after a ConfigMap-only change. |
| ESPEON redirects to EEVEE login repeatedly | Confirm the EEVEE access/refresh cookies are valid and the two workloads mount the same `eevee-platform-module-sessions/espeon` value and issuer. |
| API/WS returns 401 or closes after a few minutes | Verify module-session secret/issuer, browser clock, and the renewal request to `/api/v1/platform/modules/espeon/session`. |
| Existing learner sees a conflict on entry | Review the legacy ESPEON account and run the explicit identity-binding Job; do not delete or auto-match accounts by e-mail. |
| Helm hook fails | Inspect `kubectl -n "$NAMESPACE" logs job/<identity-job>`. Check ESPEON DB connectivity, database credential key, and image pull access. |

## SQL-lab execution constraint

The ESPEON interactive lab currently depends on Docker-oriented execution and
persistent lab state. The chart makes its frontend/backend reachable and
healthy, but a standard Kubernetes pod is not automatically able to provide
that executor. Do not treat green HTTP health checks as proof that interactive
lab workloads run in production. Before enabling those workloads, approve and
implement an isolated Kubernetes execution design (or a deliberately managed
Docker-capable runner), including storage, resource limits, and tenant
isolation.

## Adding the next module

Use the ESPEON shape as the review baseline: module manifest, EEVEE registry
entry, short-lived audience-bound session verifier, independent chart/services,
gateway route, health probe, tests, feature flags, and an explicit data/context
migration plan. A registry entry or feature flag alone must never expose an
unfinished module.
