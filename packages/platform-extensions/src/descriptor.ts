import {
  DESCRIPTOR_SCHEMA_VERSION,
  MAX_LIST_LENGTH,
  SEMVER_PATTERN,
} from './constants.js';
import { throwPolicyError } from './errors.js';
import type { ExtensionDescriptor, ModuleRequirement } from './types.js';
import {
  assertPlainRecord,
  readCapabilities,
  readIdentifier,
  readScopedPermission,
  readUniqueStrings,
} from './validation.js';

const DESCRIPTOR_KEYS = [
  'schemaVersion',
  'applicationId',
  'moduleId',
  'version',
  'capabilities',
  'permissions',
  'requires',
];
const REQUIREMENT_KEYS = ['moduleId', 'major'];

function readRequirements(
  value: unknown,
  moduleId: string,
): ModuleRequirement[] {
  if (!Array.isArray(value) || value.length > MAX_LIST_LENGTH) {
    throwPolicyError('Invalid requires');
  }

  const seen = new Set<string>();
  return value.map((item: unknown) => {
    assertPlainRecord(item, REQUIREMENT_KEYS, 'requirement');
    const dependency = readIdentifier(item.moduleId, 'required moduleId');
    const { major } = item;
    const isValidMajor = Number.isSafeInteger(major) && (major as number) >= 0;
    if (dependency === moduleId || seen.has(dependency) || !isValidMajor) {
      throwPolicyError('Invalid required module or major');
    }
    seen.add(dependency);
    return Object.freeze({ moduleId: dependency, major: major as number });
  });
}

/**
 * Validates untrusted descriptor metadata and returns a deeply frozen copy.
 * Unknown fields, schema majors, capabilities and foreign permissions fail
 * closed with an {@link ExtensionPolicyError}.
 */
export function validateDescriptor(
  value: unknown,
): Readonly<ExtensionDescriptor> {
  assertPlainRecord(value, DESCRIPTOR_KEYS, 'descriptor');
  if (value.schemaVersion !== DESCRIPTOR_SCHEMA_VERSION) {
    throwPolicyError('Unsupported descriptor schema major');
  }

  const applicationId = readIdentifier(value.applicationId, 'applicationId');
  const moduleId = readIdentifier(value.moduleId, 'moduleId');
  const { version } = value;
  if (typeof version !== 'string' || !SEMVER_PATTERN.test(version)) {
    throwPolicyError('Invalid module version');
  }

  const capabilities = readCapabilities(value.capabilities);
  const permissions = readUniqueStrings(value.permissions, 'permissions').map(
    (permission) => readScopedPermission(permission, applicationId, moduleId),
  );
  const requires = readRequirements(value.requires, moduleId);

  return Object.freeze({
    schemaVersion: DESCRIPTOR_SCHEMA_VERSION,
    applicationId,
    moduleId,
    version,
    capabilities: Object.freeze(capabilities),
    permissions: Object.freeze(permissions),
    requires: Object.freeze(requires),
  });
}
