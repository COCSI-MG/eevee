# EEVEE development commands

Run these commands from the **EEVEE repository**, using Node 22, Docker, Minikube, kubectl and Make. ESPEON, Ninetails and exercises are optional independent applications: configure and start them in their own repositories, using their own Node versions. Ninetails uses Node 24 in its own process and does not change EEVEE's runtime.

## Start EEVEE

After installing dependencies with `make setup` and configuring `platform-api/.env`:

```powershell
# Terminal 1: Minikube, PostgreSQL/Redis, source storage and its tunnel.
make up
# Terminal 2: cd platform-api && npm run start:dev
make up-platform-api
# Terminal 3: cd assignment-runner && npm run start:dev
make up-assignment-runner
# Terminal 4: cd front && npm run dev
make up-front
```

Use `make prepare-workers` to build/load the current development worker images into Minikube. Run/review EEVEE migrations separately using `make migration-show` and `make migration-run`. Keep the storage terminal open. Each application runs normally in its own terminal; Ctrl+C stops that application's npm process.

The frontend serves **http://localhost:3000** and the API uses 3010. Storage is port-forwarded on 3320. The runner's read-only health listener defaults to 3099. Next's normal development rewrites forward registered module routes; there is no separate local gateway or process supervisor.

Select Node 22 in EEVEE's terminals before running npm/Make. `make down` stops EEVEE infrastructure, retaining volumes. External applications/workspaces are managed in their own repositories.

On Windows, NVM switches a shared Node symlink. To keep EEVEE on 22 and Ninetails on 24 at the same time, put each installed version's directory first on `PATH` in its own terminal, or use an explicit Node executable/container. For example, EEVEE's terminal can prepend `$env:NVM_HOME\v22.12.0`, while Ninetails's terminal prepends its installed Node 24 directory. This also keeps npm's child processes on the selected version.

## Registration and health

[The integration catalog](../../integrations/README.md) contains EEVEE's reviewed registration snapshots. Inspect them with `make integrations`, regenerate release configuration with `make sync-integrations`, and explicitly prepare host registration with `make configure-local`. Build the shared SDK first when its source changes. The host requires no external checkout to inspect registrations or start its own services.

Modules are disabled by default in the catalog. EEVEE starts independently with all external applications stopped. Enable only the desired catalog entries, then run `make configure-local` and restart the API/frontend. Configuration is optional for core EEVEE.

`make configure-local` writes ignored `platform-api/.env.integrations`, which the API loads alongside its regular `.env`; explicit `.env` values take priority. It contains module registration and credentials, including health targets automatically derived from each manifest's public health path and backend routing. It does not configure/start services or require Docker/kubectl. Private keys remain in ignored `scripts/development/.state/integration-keys.json` and are reused. Older `.state/*.env` profiles are no longer loaded. Application `.env` files are preserved. Privately hand matching credentials to the corresponding external application.

Open `/modules` for role-appropriate navigation, module icons and service status. The page polls **`GET /v1/platform/modules/status`** on the authenticated Platform API every 15 seconds. The API checks PostgreSQL, Redis, storage, runner readiness and enabled modules' registered backend targets. There is no separate health-map setup. Missing targets are not probed; stopped optional services are reported as unavailable. Probes never pass through the frontend proxy and never gate core startup/readiness. The page displays the API's results without running its own service probes. These checks do not provision a workspace or run a grading job.

## External applications

Start applications from their own repositories, following their own README/deployment instructions. For the current sources, the native commands are:

- **ESPEON backend:** from `ESPEON/backend`, `node --env-file=.env source/index.js`; frontend: from `ESPEON/frontend`, `npm run dev`.
- **Ninetails:** from its repository, `node --env-file=.env server.mjs --dev` with Node 24.
- **Exercises:** from its repository, `npm run dev` after configuring its own environment and preparing its PGlite assets.

Each application owns its database/runtime/image setup. For local integration, EEVEE expects ESPEON HTTP/WS on 3200/3201 and frontend on 5173, Ninetails on 3100 and exercises on 3202. Configure those ports/origins in the external application; EEVEE does not start them. ESPEON's Vite proxy variables can be supplied in its frontend terminal (`ESPEON_BACKEND_URL=http://127.0.0.1:3200`, `ESPEON_WEBSOCKET_URL=ws://127.0.0.1:3201`, `ESPEON_HMR_CLIENT_PORT=3000`).

ESPEON's backend needs its own metadata database, `ESPEON_PLATFORM_AUTH_ENABLED=true`, `ESPEON_PUBLIC_ORIGIN=http://localhost:3000`, `EEVEE_ACTIVITY_HOST_URL=http://127.0.0.1:3010/v1/activity-integration/v1`, dedicated matching workload/session keys and the explicit local HTTP opt-in. Set `ESPEON_HTTP_PORT=3200` and `ESPEON_WS_PORT=3201`. Preserve existing encryption keys and identity mappings.

Ninetails needs its own runtime image, state database and gateway key. Set its public origin to the EEVEE entrypoint, host API to `http://127.0.0.1:3010/v1` and storage to `http://127.0.0.1:3320`. Its Kubernetes driver expects an in-cluster controller; its Docker driver is the local development option. The independent exercises app uses the host SDK endpoint plus its dedicated credential and expected public origin. Never put these credentials in manifests or browser environment variables.

To test, use existing teacher/student/class data: native grading, private resources, Ninetails source/attempt continuity, ESPEON SQL and exercise preview/link/seed. Enable Ninetails explicitly on supported assignments. New exercise seed records remain drafts; existing IDs/history and staff-only evidence stay protected.
