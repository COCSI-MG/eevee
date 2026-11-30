export {
  DESCRIPTOR_SCHEMA_VERSION,
  KNOWN_CAPABILITIES,
  type Capability,
} from './constants.js';
export { ExtensionPolicyError } from './errors.js';
export { validateDescriptor } from './descriptor.js';
export { TrustedExtensionRegistry } from './registry.js';
export type {
  ExtensionDescriptor,
  ExtensionGrants,
  ExtensionHandle,
  ModuleRequirement,
} from './types.js';
