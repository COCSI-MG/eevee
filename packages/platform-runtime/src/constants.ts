/** Protocol identifier carried by every command, record and event. */
export const PROTOCOL: string = 'eevee.platform.execution.v1';

/** Name of the shared queue that carries accepted execution commands. */
export const COMMAND_QUEUE: string = 'platform-execution-v1';

export const EXECUTION_OPERATIONS = ['execute', 'read', 'cancel'];

export const TERMINAL_STATUSES = ['completed', 'failed', 'cancelled'];

/** Maximum distance between `issuedAt` and `expiresAt` of a command. */
export const REQUEST_LIFETIME_MS = 60_000;

/** Tolerated clock skew for commands issued slightly in the future. */
export const CLOCK_SKEW_MS = 5_000;

export const DEFAULT_MAX_ENVELOPE_BYTES = 196_608;

export const MIN_SIGNING_KEY_LENGTH = 32;

export const DISPATCH_CLAIM_TTL_MS = 86_400_000;

export const CLIENT_REQUEST_TIMEOUT_MS = 15_000;

export const LOOPBACK_HOSTNAMES = ['127.0.0.1', 'localhost', '[::1]'];
