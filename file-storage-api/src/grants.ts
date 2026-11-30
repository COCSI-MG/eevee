import {
  issueFileStorageGrant,
  verifyFileStorageGrant,
  type FileStorageGrant,
  type FileStoragePermission,
} from '@cocsi-mg/eevee-file-storage';
import { fail } from './errors';

export type GrantPermission = FileStoragePermission;

/**
 * Compatibility boundary for the HTTP service. The reusable package owns the
 * wire format and signature semantics; this adapter turns all failures into
 * the intentionally opaque HTTP authorization response.
 */
export function issueGrant(
  secret: string,
  scope: string,
  permissions: GrantPermission[] = ['read', 'write'],
  ttl = 300,
): string {
  try {
    return issueFileStorageGrant({
      secret,
      scope,
      permissions,
      ttlSeconds: ttl,
    });
  } catch {
    fail(400, 'Invalid storage grant');
  }
}

export function verifyGrant(
  secret: string,
  token: string | undefined,
  scope: string,
  permission: GrantPermission,
  snapshotId?: string,
): FileStorageGrant {
  try {
    return verifyFileStorageGrant(secret, token, scope, permission, snapshotId);
  } catch {
    fail(403, 'Storage grant denied');
  }
}
