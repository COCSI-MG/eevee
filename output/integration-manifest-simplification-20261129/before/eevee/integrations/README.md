# Reviewed integration registrations

EEVEE's [catalog.json](catalog.json) selects reviewed registration files under [manifests/](manifests/). Modules are optional and disabled by default. These are metadata snapshots, not external application source. EEVEE can inspect/register them without cloning, installing, configuring or starting the external repositories. Each external application owns its runtime/dependencies: EEVEE can run on Node 22 while Ninetails uses Node 24.

| Module | Host registration | Icon |
| --- | --- | --- |
| Ninetails | [ninetails.json](manifests/ninetails.json) | terminal |
| ESPEON | [espeon.json](manifests/espeon.json) | database |
| Exercises | [learning-exercises.json](manifests/learning-exercises.json) | book-open |

Edit `moduleDefinition.id` for the stable module identity, `label` for the visible name, and `icon` for an approved icon. ESPEON's visible name is **ESPEON**; the description explains its SQL lab. Built-in paths/roles remain reviewed host security fields. New integrations use generic definitions/providers/experiences and the existing class feed.

The **shared npm package definition** is [packages/learning-module-contracts/package.json](../packages/learning-module-contracts/package.json): name, version, exports, dependencies and package files. The manifest contract is [integration-manifest.ts](../packages/learning-module-contracts/src/integration-manifest.ts) and its exported [JSON Schema](../packages/learning-module-contracts/integration-manifest.schema.json). Current 0.2.0 is local unpublished source; published 0.1.0 lacks the activity/manifest API.

An external app owns its own `package.json` and source `integration/manifest.json`. The reviewed copy's `packageDefinitions` are informational references relative to that original external manifest, not paths EEVEE resolves or executes. Ninetails' npm definition is in its own repository's `package.json`; ESPEON has `backend/package.json` and `frontend/package.json`; exercises has its own `package.json`. Module IDs and npm package names serve different purposes.

```powershell
make integrations
make sync-integrations
make configure-local
```

The first command lists registrations and external package-reference roles. The second validates metadata and generates EEVEE's `infrastructure/release/eevee.values.yaml` plus `integrations.values.json`, using the independent image inputs in `eevee.images.values.json`. JSON is valid YAML, so existing Helm `-f` usage works. No package publication, application installation or deployment occurs. The third writes only EEVEE's private `platform-api/.env.integrations` and retains existing host keys. It is separate configuration, never a startup wrapper.

To add an integration, review the external app's exported manifest against the shared contract, store the approved registration under `manifests/`, add its deployment backend origin/provider bindings to the catalog, configure dedicated host/module credentials, explicitly enable it, synchronize and restart EEVEE's API/frontend. The external team/operator starts and deploys its service independently. In development, Next rewrites derive module routing from metadata. Production uses the existing Helm gateway. Disabled modules are not probed; unavailable optional modules do not affect core startup. Registration never authorizes automatic code installation or setup.

Health registration is automatic: the SDK's `integrationHealthPath()` combines `moduleDefinition.healthPath` with `routing.preservePrefix`; local registration uses `routing.backendPort` on loopback. ESPEON therefore resolves to `http://127.0.0.1:3200/healthz`, Ninetails to `http://127.0.0.1:3100/ninetails/api/healthz`, and exercises to `http://127.0.0.1:3202/modules/learning-exercises/api/healthz`. An optional catalog `backendOrigins.local` can override the local address; `backendOrigins.release` supplies the deployment origin. Health paths are not repeated in the catalog.

The resolved private `healthEndpoint` is included in `PLATFORM_MODULE_DEFINITIONS_JSON` by local/release configuration. The authenticated Platform API probes it directly and omits it from public module metadata. `PLATFORM_MODULE_HEALTH_URLS_JSON` remains only a legacy operator override; new integrations need no separate health map.

For the local verification shown by `/modules`:

1. Set `enabled: true` only for the modules to test in `catalog.json`.
2. Run `make integrations` to inspect resolved health targets, then `make configure-local`.
3. Restart EEVEE's API and frontend in their existing terminals. This loads the registration and rewrites; no migrations or package publication are needed for health checks.
4. Start each selected external application from its own repository, using its own runtime/configuration.
5. Refresh `/modules`. `Verificação não configurada` means no target was loaded; `Serviço indisponível` means the target exists but the backend does not return a successful health handshake. A stopped backend never prevents core EEVEE from running.

Credentials are server-only environment/Secret values; manifest `credentialEnv` holds a variable name, never a key. EEVEE's ignored host key file is used for private operator handoff. Public contexts must exclude private answers and detection evidence. Provider callbacks still recheck current role, class membership and activity scope.

See [onboarding](../docs/integration-onboarding.md) and [EEVEE startup](../scripts/development/README.md). Older external deployment descriptors, such as ESPEON's `module.manifest.json`, do not replace the reviewed host registration.
