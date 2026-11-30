export interface StatusErrorDetails {
  status: number;
  executionId?: string;
  cause?: unknown;
}

export type StatusError = Error & StatusErrorDetails;

/**
 * Creates an `Error` whose details are plain enumerable properties, so they
 * survive logging and JSON serialization of the error object.
 */
export function createStatusError(
  message: string,
  details: StatusErrorDetails,
): StatusError {
  return Object.assign(new Error(message), details);
}

export function throwStatusError(status: number, message: string): never {
  throw createStatusError(message, { status });
}
