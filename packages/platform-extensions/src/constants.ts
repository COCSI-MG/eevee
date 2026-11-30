/** Major version of the descriptor contract accepted by this package. */
export const DESCRIPTOR_SCHEMA_VERSION = 1;

export type Capability = 'execution.batch' | 'ui.navigation';

/** Capabilities a descriptor may request. Anything else fails closed. */
export const KNOWN_CAPABILITIES: readonly Capability[] = Object.freeze([
  'execution.batch',
  'ui.navigation',
]);

/** Application, module and permission-action identifiers. */
export const IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

/** Plain `major.minor.patch` without leading zeros, pre-release or build tags. */
export const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Upper bound for every list in descriptors, grants and host policies. */
export const MAX_LIST_LENGTH = 64;
