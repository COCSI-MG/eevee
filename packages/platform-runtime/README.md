# @cocsi-mg/eevee-platform-runtime

Signed, application-scoped execution protocol shared by EEVEE platform
applications (for example the EEVEE assignment runner and ESPEON).

An application builds a command with `createClient`, signs it with its own key
and posts it to the runner. The runner verifies it with `createGateway`, stores
an execution record and queues it on `COMMAND_QUEUE`; `createDispatcher` then
runs the job once, scoped to the application, realm, subject, module and
resource that created it.

The package has no runtime dependencies and reads no environment variables.

## Usage

CommonJS / TypeScript:

```ts
import {
  createClient,
  keyFor,
  COMMAND_QUEUE,
  digest,
  jobName,
} from '@cocsi-mg/eevee-platform-runtime';
import type {
  ExecutionRecord,
  ExecutionState,
} from '@cocsi-mg/eevee-platform-runtime';

const client = createClient({
  application: 'espeon',
  realm: 'espeon',
  key: process.env.ESPEON_PLATFORM_KEY!, // at least 32 characters
  endpoint: 'http://127.0.0.1:3031/platform/v1/commands',
});

const record = await client.execute(principal, {
  module: 'sql-lab',
  resource: 'exercise-1',
  workerType: 'node_default_postgresql',
  workerData: { files: {} },
});
```

Node ESM (named and default imports both work):

```js
import runtime from '@cocsi-mg/eevee-platform-runtime';
import { createClient } from '@cocsi-mg/eevee-platform-runtime';
```

## API

| Export                                | Purpose                                                                     |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `PROTOCOL`, `COMMAND_QUEUE`           | Protocol identifier and shared queue name.                                  |
| `canonical(value)`, `digest(value)`   | Deterministic JSON serialization and its SHA-256 hex digest.                |
| `artifactScope(...)`, `jobName(...)`  | Scoped artifact namespace and Kubernetes job name (`ep-` + 60 hex chars).   |
| `keyFor(command)`                     | State key `eevee:platform:v1:<application>:<execution UUID>`.               |
| `principalFor(principal, app, realm)` | Rejects principals from another application or realm.                       |
| `sign(command, key)`, `verify(...)`   | HMAC-SHA256 envelopes and their verification against trusted profiles.      |
| `createClient(options)`               | Application-side client (`execute`, `read`, `cancel`, `prepare`, `submit`). |
| `createGateway(options)`              | Trusted ingress: verify, deduplicate, accept/read/cancel.                   |
| `createDispatcher(options)`           | Queue consumer that runs each accepted job at most once.                    |
| `createMemoryState()`                 | In-memory `ExecutionState` for tests and single-process use.                |

Errors carry a numeric `status` (400, 401, 403, 404, 409, 413 or 503). When the
outcome of a network or queue operation is uncertain, the error also carries
the `executionId` so the caller can inspect it instead of retrying blindly.

## Source layout

```
src/
  index.ts         public entry point (re-exports only)
  constants.ts     protocol constants and limits
  types.ts         public and internal types
  errors.ts        status-carrying errors
  validation.ts    identifier, subject and UUID validators
  canonical.ts     canonical JSON and digest
  command.ts       protocol command validation
  scope.ts         artifact scope, job names, principal and scope checks
  keys.ts          state and claim keys
  signing.ts       sign / verify
  events.ts        execution events
  gateway.ts       createGateway
  dispatcher.ts    createDispatcher
  client.ts        createClient
  memory-state.ts  createMemoryState
test/
  runtime.test.cjs tests run against the built dist/
```

## Development

```sh
npm install
npm run build      # clean dist/ and compile src/ with tsc (JS + .d.ts)
npm test           # node --test against dist/ (build first)
npm run typecheck  # tsc --noEmit
npm run format     # prettier, using ../.prettierrc
```

The build emits CommonJS to `dist/` with generated declarations, so the types
always match the implementation. Only `dist/` and this README are published;
`prepublishOnly` builds and tests before publishing.
