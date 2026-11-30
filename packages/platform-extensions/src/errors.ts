/** Thrown whenever a descriptor, grant or host policy check fails closed. */
export class ExtensionPolicyError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'ExtensionPolicyError';
  }
}

export function throwPolicyError(message: string): never {
  throw new ExtensionPolicyError(message);
}
