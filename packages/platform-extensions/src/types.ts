import type { Capability } from './constants.js';

export type { Capability };

export interface ModuleRequirement {
  readonly moduleId: string;
  readonly major: number;
}

export interface ExtensionDescriptor {
  readonly schemaVersion: 1;
  readonly applicationId: string;
  readonly moduleId: string;
  readonly version: string;
  readonly capabilities: readonly Capability[];
  readonly permissions: readonly string[];
  readonly requires: readonly ModuleRequirement[];
}

export interface ExtensionGrants {
  capabilities?: readonly Capability[];
  permissions?: readonly string[];
}

export interface ExtensionHandle {
  readonly applicationId: string;
  readonly moduleId: string;
  assertCapability(name: Capability): void;
  assertPermission(name: string): void;
}

/** Host-owned policy: the upper bound of what any module may be granted. */
export type ExtensionHostPolicy = {
  applicationId: string;
  allowedCapabilities?: readonly Capability[];
  allowedPermissions?: readonly string[];
};

/** Read-only view of a registered module returned by `list()`. */
export type ExtensionRegistryEntry = Readonly<{
  descriptor: Readonly<ExtensionDescriptor>;
  enabled: boolean;
  grantedCapabilities: readonly Capability[];
  grantedPermissions: readonly string[];
}>;
