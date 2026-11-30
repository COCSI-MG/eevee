import { IDENTIFIER_PATTERN, type Capability } from './constants.js';
import { throwPolicyError } from './errors.js';
import { validateDescriptor } from './descriptor.js';
import type {
  ExtensionDescriptor,
  ExtensionGrants,
  ExtensionHandle,
  ExtensionHostPolicy,
  ExtensionRegistryEntry,
} from './types.js';
import {
  assertPlainRecord,
  hasOwnProperty,
  readCapabilities,
  readIdentifier,
  readUniqueStrings,
} from './validation.js';

interface RegisteredModule {
  descriptor: Readonly<ExtensionDescriptor>;
  /** Incremented on every enable/disable so older handles become revoked. */
  epoch: number;
  enabled: boolean;
  capabilities: Set<string>;
  permissions: Set<string>;
}

const GRANT_KEYS = ['capabilities', 'permissions'];

function majorVersionOf(version: string): number {
  return Number(version.split('.')[0]);
}

/**
 * In-process host policy registry for reviewed, statically imported modules.
 * It is not an installer, code sandbox or user-authentication layer.
 */
export class TrustedExtensionRegistry {
  #applicationId: string;
  #capabilities: Set<string>;
  #permissions: Set<string>;
  #modules = new Map<string, RegisteredModule>();

  constructor({
    applicationId,
    allowedCapabilities = [],
    allowedPermissions = [],
  }: ExtensionHostPolicy) {
    this.#applicationId = readIdentifier(applicationId, 'applicationId');
    this.#capabilities = new Set(readCapabilities(allowedCapabilities));

    const permissions = readUniqueStrings(
      allowedPermissions,
      'allowedPermissions',
    );
    const isScopedToApplication = (permission: string): boolean => {
      const parts = permission.split(':');
      return (
        parts.length === 3 &&
        parts[0] === applicationId &&
        IDENTIFIER_PATTERN.test(parts[1]!) &&
        IDENTIFIER_PATTERN.test(parts[2]!)
      );
    };
    if (!permissions.every(isScopedToApplication)) {
      throwPolicyError(
        'Allowed permissions must be scoped to this application and a module',
      );
    }
    this.#permissions = new Set(permissions);
  }

  /** Validates and registers a descriptor. Modules start disabled. */
  registerTrusted(input: unknown): Readonly<ExtensionDescriptor> {
    const descriptor = validateDescriptor(input);
    if (descriptor.applicationId !== this.#applicationId) {
      throwPolicyError('Application mismatch');
    }
    if (this.#modules.has(descriptor.moduleId)) {
      throwPolicyError('Module already registered');
    }
    const exceedsHostPolicy =
      descriptor.capabilities.some((name) => !this.#capabilities.has(name)) ||
      descriptor.permissions.some((name) => !this.#permissions.has(name));
    if (exceedsHostPolicy) {
      throwPolicyError('Descriptor exceeds host policy');
    }

    // Dependencies must already be registered. This intentionally forbids cycles
    // and unknown optional requirements from silently becoming active later.
    for (const requirement of descriptor.requires) {
      const dependency = this.#modules.get(requirement.moduleId);
      if (
        !dependency ||
        majorVersionOf(dependency.descriptor.version) !== requirement.major
      ) {
        throwPolicyError(
          'Unknown required module or unsupported dependency major',
        );
      }
    }

    this.#modules.set(descriptor.moduleId, {
      descriptor,
      epoch: 0,
      enabled: false,
      capabilities: new Set(),
      permissions: new Set(),
    });
    return descriptor;
  }

  /**
   * Enables a module with an explicit subset of its descriptor and the host
   * policy. Returns a handle that must be checked at operation time.
   */
  enable(
    moduleId: string,
    grants: ExtensionGrants = {},
  ): Readonly<ExtensionHandle> {
    assertPlainRecord(grants, GRANT_KEYS, 'grants');
    const extension = this.#requireModule(moduleId);
    const capabilities = readCapabilities(
      hasOwnProperty(grants, 'capabilities') ? grants.capabilities : [],
    );
    const permissions = readUniqueStrings(
      hasOwnProperty(grants, 'permissions') ? grants.permissions : [],
      'permission grants',
    );

    const exceedsPolicy =
      capabilities.some(
        (name) =>
          !extension.descriptor.capabilities.includes(name) ||
          !this.#capabilities.has(name),
      ) ||
      permissions.some(
        (name) =>
          !extension.descriptor.permissions.includes(name) ||
          !this.#permissions.has(name),
      );
    if (exceedsPolicy) {
      throwPolicyError('Grant exceeds descriptor or host policy');
    }
    for (const requirement of extension.descriptor.requires) {
      if (!this.#requireModule(requirement.moduleId).enabled) {
        throwPolicyError('Required module is disabled');
      }
    }

    // Re-enabling/regranting revokes old handles. No ambient grants are inferred.
    extension.epoch += 1;
    extension.enabled = true;
    extension.capabilities = new Set(capabilities);
    extension.permissions = new Set(permissions);

    const epoch = extension.epoch;
    const assertLive = (): void => {
      if (!extension.enabled || extension.epoch !== epoch) {
        throwPolicyError('Extension handle revoked');
      }
    };

    return Object.freeze({
      applicationId: this.#applicationId,
      moduleId,
      assertCapability: (name: Capability): void => {
        assertLive();
        if (!extension.capabilities.has(name)) {
          throwPolicyError('Capability not granted');
        }
      },
      assertPermission: (name: string): void => {
        assertLive();
        if (!extension.permissions.has(name)) {
          throwPolicyError('Permission not granted');
        }
      },
    });
  }

  /**
   * Disables a module and, transitively, every module that requires it.
   * Returns the revoked module ids in revocation order.
   */
  disable(moduleId: string): readonly string[] {
    this.#requireModule(moduleId);
    const revoked = new Set([moduleId]);

    // Revoke dependent modules transitively, even if they are currently disabled.
    // The set grows while it is iterated, which walks the dependency graph.
    for (const name of revoked) {
      const extension = this.#requireModule(name);
      extension.enabled = false;
      extension.epoch += 1;
      extension.capabilities.clear();
      extension.permissions.clear();

      for (const [otherId, other] of this.#modules) {
        const dependsOnRevoked = other.descriptor.requires.some(
          (requirement) => requirement.moduleId === name,
        );
        if (dependsOnRevoked) {
          revoked.add(otherId);
        }
      }
    }
    return Object.freeze([...revoked]);
  }

  /** Snapshot of every registered module and its current grants. */
  list(): readonly ExtensionRegistryEntry[] {
    const entries = [...this.#modules.values()].map((extension) =>
      Object.freeze({
        descriptor: extension.descriptor,
        enabled: extension.enabled,
        grantedCapabilities: Object.freeze([
          ...extension.capabilities,
        ]) as readonly Capability[],
        grantedPermissions: Object.freeze([...extension.permissions]),
      }),
    );
    return Object.freeze(entries);
  }

  #requireModule(moduleId: string): RegisteredModule {
    const extension = this.#modules.get(moduleId);
    if (!extension) {
      throwPolicyError('Unknown module');
    }
    return extension;
  }
}
