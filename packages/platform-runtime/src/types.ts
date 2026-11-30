/** An authenticated actor, always bound to one application and realm. */
export type ApplicationPrincipal = {
  application: string;
  realm: string;
  subject: string;
  roles?: string[];
  permissions?: string[];
};

/** Everything a worker needs to know about who owns an execution. */
export type ExecutionScope = ApplicationPrincipal & {
  module: string;
  resource: string;
  executionId: string;
  artifactScope: string;
};

/** Persisted state of one execution, as returned by the gateway and client. */
export type ExecutionRecord = ExecutionScope & {
  protocol: string;
  status: string;
  acceptedAt: number;
  commandDigest: string;
  jobName: string;
  events: any[];
  result?: unknown;
  error?: string;
  cancelRequested?: boolean;
};

/** Trusted, server-side registration of an application allowed to execute. */
export type ApplicationProfile = {
  realm: string;
  key: string;
  modules: string[];
  operations: string[];
  workerTypes: string[];
  maxBytes?: number;
};

/**
 * Storage port for execution records and one-shot claims. Implementations must
 * make `claim`, `create` and `transition` atomic (see `createMemoryState`).
 */
export interface ExecutionState {
  claim(key: string, ttl: number): Promise<boolean>;
  create(key: string, value: ExecutionRecord): Promise<boolean>;
  get(key: string): Promise<ExecutionRecord | null>;
  transition(
    key: string,
    allowed: string[],
    patch: Partial<ExecutionRecord>,
  ): Promise<ExecutionRecord | null>;
}

export interface ExecutionQueue {
  add(envelope: any, id: string): Promise<unknown>;
  cancel(name: string, envelope: any): Promise<unknown>;
}

export interface GatewayOptions {
  applications: Record<string, ApplicationProfile>;
  state: ExecutionState;
  queue: ExecutionQueue;
  now?: () => number;
}

export interface ExecutionGateway {
  handle(envelope: any): Promise<ExecutionRecord>;
}

export interface ExecutionWorker {
  execute(
    name: string,
    type: string,
    data: any,
    scope: ExecutionScope,
  ): Promise<unknown>;
}

export interface DispatcherOptions {
  applications: Record<string, ApplicationProfile>;
  state: ExecutionState;
  worker: ExecutionWorker;
  now?: () => number;
}

export type ExecutionDispatcher = (
  envelope: any,
) => Promise<ExecutionRecord | null>;

export interface ClientOptions {
  application: string;
  realm: string;
  key: string;
  endpoint: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export interface ExecutionClient {
  prepare(operation: string, principal: ApplicationPrincipal, input: any): any;
  submit(command: any): Promise<ExecutionRecord>;
  execute(
    principal: ApplicationPrincipal,
    input: any,
  ): Promise<ExecutionRecord>;
  read(principal: ApplicationPrincipal, input: any): Promise<ExecutionRecord>;
  cancel(principal: ApplicationPrincipal, input: any): Promise<ExecutionRecord>;
}

// Internal shapes below are not re-exported from the package entry point.

export interface ArtifactReference {
  scope: string;
  digest: string;
  size: number;
}

/** A validated protocol command, the payload that gets signed. */
export interface ExecutionCommand {
  protocol: string;
  application: string;
  realm: string;
  subject: string;
  module: string;
  resource: string;
  executionId: string;
  requestId: string;
  operation: string;
  issuedAt: number;
  expiresAt: number;
  workerType?: string;
  workerData?: unknown;
  artifacts?: ArtifactReference[];
}

export interface SignedEnvelope {
  command: ExecutionCommand;
  signature: string;
}

export interface ExecutionEvent {
  protocol: string;
  version: 1;
  eventId: string;
  application: string;
  realm: string;
  subject: string;
  module: string;
  resource: string;
  executionId: string;
  name: string;
  occurredAt: string;
}

/** Caller-supplied fields for `ExecutionClient.prepare`. */
export interface ExecutionInput {
  module: string;
  resource: string;
  executionId?: string;
  workerType?: string;
  workerData?: unknown;
  artifacts?: ArtifactReference[];
}
