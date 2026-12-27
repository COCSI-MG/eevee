# EEVEE agent guide

## Project context

EEVEE is a programming education platform with isolated assignment execution.

- `front/`: Next.js 15 / React 19 UI, Monaco editor, Tailwind and shared UI components.
- `platform-api/`: NestJS API for authentication, classes, assignments, templates
  and attempts; TypeORM/PostgreSQL persistence and BullMQ/Redis messaging.
- `assignment-runner/`: NestJS execution service; creates Kubernetes worker Jobs
  and translates their logs into grading results.
- `file-storage-api/`: workspace files, immutable execution snapshots and template
  resources on shared storage.
- `packages/execution-contracts/`: shared contracts used across service boundaries.
- `images/`: runtime images and the shared worker bootstrap.
- `infrastructure/`: local Compose, storage setup and Helm deployment configuration.

Execution flows from the frontend through the API and Redis queue to the runner
and worker Job. The bootstrap materializes files before execution. Platform-domain
queue consumers belong in the API; Kubernetes execution consumers belong in the runner.

## Load context selectively

Start with `git status` and the issue or PR being changed. Read the affected code,
its tests and one existing example before implementing. Confirm the current
branch and source state instead of relying on an earlier chat's results.

Use the relevant guide rather than loading every document:

- [Local setup and environment](docs/local-development.md).
- [Architecture](.github/skills/eevee-architecture-overview/SKILL.md).
- [Worker extension contract](.github/skills/worker-execution-strategies/SKILL.md).
- [Kubernetes orchestration](.github/skills/kubernetes-job-orchestration/SKILL.md).
- [API conventions](.github/skills/platform-api-conventions/SKILL.md).
- [Operational validation harness](.github/specs/eevee-operational-harness.md).

Check commands and behavior against the current `Makefile`, module `package.json`
and implementation when a guide disagrees. Keep this file short; put detailed
procedures in the existing guides or a focused repository skill.

## Setup and running locally

Use Node.js 22, npm, Docker Compose, Minikube and `kubectl`. Run Make targets from
the repository root. Compose alone does not run the complete application.

1. Run `make setup` to install dependencies and build shared contracts/storage.
2. Create missing local files from `platform-api/.env.example` and
   `assignment-runner/.env.example`; preserve existing configuration. Configure
   `front/.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:3010/v1`.
   Follow the local setup guide for database, Redis, JWT and storage settings.
3. Run `make up` to start Minikube, PostgreSQL and Redis.
4. In a separate terminal, run `make up-file-storage-api` and leave its tunnel
   open. It prepares storage and fills missing API storage settings. Configure
   the runner with the same signing secret and the worker-accessible storage URL.
5. Against the intended local database, run `make migration-run` and `make seed`.
6. Run `make prepare-workers` to build/load runtime and bootstrap images.
7. Start `make up-platform-api`, `make up-assignment-runner` and `make up-front`
   in separate terminals. API defaults to port 3010, frontend to 3000.

Verify the Kubernetes context before cluster operations; local checks should
explicitly target Minikube. Reload changed images into Minikube before testing.
Keep local `.env` files, secrets, `node_modules/` and generated output out of commits.

## Testing and validation

Install dependencies first. Before API/frontend suites, prepare their shared
contracts and File Storage HTTP fixture from this checkout:

```sh
npm --prefix packages/execution-contracts run build
npm --prefix file-storage-api run build:service
```

Run the checks relevant to the change:

| Area | Command from repository root |
| --- | --- |
| API | `npm --prefix platform-api test -- --runInBand` |
| Runner | `npm --prefix assignment-runner test -- --runInBand` |
| Frontend | `npm --prefix front test -- --runInBand` |
| File Storage | `npm --prefix file-storage-api test` |
| API build | `npm --prefix platform-api run build` |
| Runner build | `npm --prefix assignment-runner run build` |
| Frontend build | `npm --prefix front run build` |
| Helm | `helm lint infrastructure/helm/eevee` |
| Deployment scripts | `bash scripts/test-deploy-release.sh` |
| Documentation site | `make check-docs` |

For typechecks, run `./node_modules/.bin/tsc --noEmit` inside the affected app,
using that module's installed compiler and configuration. Follow its formatter
and lint configuration; inspect scripts before using them because backend lint
commands include `--fix`.

Add meaningful regression coverage for changed behavior, including failure paths.
For workers, use the image's README/smoke harness and verify compilation errors,
partial credit, empty tests and timeout handling through grading. Test migrations
on a disposable database, including preservation of existing data. For execution,
availability or performance changes, extend the applicable harness with acceptance
criteria, measured evidence and remaining limitations.

Distinguish unit/mocked, Docker, Kubernetes and browser evidence in the report.
Run a suitable runtime check for behavior changes; do not equate a successful
build with a working user flow. Documentation-only edits need command/link review
and `git diff --check`, without rerunning unrelated application suites. Repeat
successful checks only after relevant edits or new evidence of a problem.

## Coding and change conventions

- Keep one issue per focused branch/worktree; use the `codex/` branch prefix.
  Preserve unrelated edits and avoid adjacent cleanup or broad formatting changes.
- Implement small, verifiable slices. Trace cross-service changes through input
  validation, persistence, scheduling, storage/bootstrap and result parsing.
- Follow the existing NestJS controller/service/module pattern. Validate request
  DTOs with the existing decorators, document endpoints with Swagger, and retain
  request context and class-access checks.
- Keep entities under `entities/`, DTOs under `dto/` and API/runner Jest specs
  beside the code as `*.spec.ts`. Frontend tests use `*.test.ts(x)` and existing
  React/Next.js component, form and data-fetching patterns.
- Match the module's TypeScript, naming, import and formatting conventions.
  Reuse existing helpers and UI components before adding abstractions or dependencies.
- Schema changes require migrations; do not enable TypeORM `synchronize` to hide
  missing migrations. Read migration scripts and configuration before running them.
- New workers must keep frontend/API/runner type registries, scheduling paths,
  image/strategy registration, editor defaults, database enums and build/deploy
  configuration consistent. Preserve the bootstrap protocol and grading contract.
- Use the repository's [PR templates](.github/PULL_REQUEST_TEMPLATE). Describe the
  final behavior, related issue, verification commands/results and material limits.
  Keep commits scoped; exclude temporary data, credentials and build artifacts.
- Before handing off, record the branch, scope, decisions, exact checks/outcomes
  and next step in the PR or task notes. Save full logs to files when useful and
  bring only relevant failures and conclusions into the chat.
