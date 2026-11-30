export const FILE_STORAGE_GRANT_AUDIENCE = 'eevee-file-storage-v1';
export const FILE_STORAGE_MAX_GRANT_TTL_SECONDS = 300;
export const FILE_STORAGE_DIGEST_PATTERN = /^[a-f0-9]{64}$/;
export const FILE_STORAGE_SCOPE_PATTERN = /^[a-z0-9-]{1,100}$/;
export const EEVEE_ASSIGNMENT_STORAGE_SCOPE_PATTERN =
  /^eevee-u[1-9]\d*-a[1-9]\d*(?:-answer-key)?$/;

export type FileStoragePermission = 'read' | 'write';

export interface FileStorageGrant {
  aud: typeof FILE_STORAGE_GRANT_AUDIENCE;
  scope: string;
  permissions: FileStoragePermission[];
  exp: number;
  snapshotId?: string;
}

export interface FileStorageGrantOptions {
  secret: string;
  scope: string;
  permissions?: readonly FileStoragePermission[];
  snapshotId?: string;
  ttlSeconds?: number;
  now?: number;
}

export function isFileStorageScope(value: unknown): value is string {
  return typeof value === 'string' && FILE_STORAGE_SCOPE_PATTERN.test(value);
}

export function isEeveeAssignmentStorageScope(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    EEVEE_ASSIGNMENT_STORAGE_SCOPE_PATTERN.test(value)
  );
}

export function isFileStorageDigest(value: unknown): value is string {
  return typeof value === 'string' && FILE_STORAGE_DIGEST_PATTERN.test(value);
}

export function isFileStoragePermission(
  value: unknown,
): value is FileStoragePermission {
  return value === 'read' || value === 'write';
}

export function isFileStorageGrant(value: unknown): value is FileStorageGrant {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const grant = value as Record<string, unknown>;
  return (
    grant.aud === FILE_STORAGE_GRANT_AUDIENCE &&
    isFileStorageScope(grant.scope) &&
    Array.isArray(grant.permissions) &&
    grant.permissions.length > 0 &&
    grant.permissions.every(isFileStoragePermission) &&
    typeof grant.exp === 'number' &&
    Number.isInteger(grant.exp) &&
    (grant.snapshotId === undefined || isFileStorageDigest(grant.snapshotId))
  );
}
