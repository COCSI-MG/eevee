import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  FILE_STORAGE_GRANT_AUDIENCE,
  FILE_STORAGE_MAX_GRANT_TTL_SECONDS,
  isFileStorageDigest,
  isFileStorageGrant,
  isFileStorageScope,
  type FileStorageGrant,
  type FileStorageGrantOptions,
  type FileStoragePermission,
} from './contracts';

function sign(secret: string, payload: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest();
}

function reject(message: string): never {
  throw new Error(message);
}

/** Issue a bounded, scope-specific capability for the file-storage HTTP API. */
export function issueFileStorageGrant({
  secret,
  scope,
  permissions = ['read', 'write'],
  snapshotId,
  ttlSeconds = FILE_STORAGE_MAX_GRANT_TTL_SECONDS,
  now = Math.floor(Date.now() / 1000),
}: FileStorageGrantOptions): string {
  if (!secret || secret.length < 32)
    reject('A storage signing secret is required');
  if (!isFileStorageScope(scope)) reject('Invalid storage scope');
  if (snapshotId !== undefined && !isFileStorageDigest(snapshotId)) {
    reject('Invalid storage snapshot');
  }
  if (
    !Number.isSafeInteger(ttlSeconds) ||
    ttlSeconds < 1 ||
    ttlSeconds > FILE_STORAGE_MAX_GRANT_TTL_SECONDS
  ) {
    reject('Invalid storage grant lifetime');
  }
  if (
    !permissions.length ||
    !permissions.every(
      (permission) => permission === 'read' || permission === 'write',
    )
  ) {
    reject('Invalid storage grant permissions');
  }

  const grant: FileStorageGrant = {
    aud: FILE_STORAGE_GRANT_AUDIENCE,
    scope,
    permissions: [...permissions],
    exp: now + ttlSeconds,
    ...(snapshotId ? { snapshotId } : {}),
  };
  const payload = Buffer.from(JSON.stringify(grant)).toString('base64url');
  return `${payload}.${sign(secret, payload).toString('base64url')}`;
}

/** Verify an opaque storage grant without exposing which claim failed. */
export function verifyFileStorageGrant(
  secret: string,
  token: string | undefined,
  scope: string,
  permission: FileStoragePermission,
  snapshotId?: string,
  now = Date.now() / 1000,
): FileStorageGrant {
  const [payload, signature, ...extra] = token?.split('.') ?? [];
  if (!secret || !payload || !signature || extra.length > 0) {
    return reject('Storage grant denied');
  }

  const expected = sign(secret, payload);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return reject('Storage grant denied');
  }

  let grant: unknown;
  try {
    grant = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return reject('Storage grant denied');
  }

  if (
    !isFileStorageGrant(grant) ||
    grant.scope !== scope ||
    grant.snapshotId !== snapshotId ||
    grant.exp <= now ||
    grant.exp > now + FILE_STORAGE_MAX_GRANT_TTL_SECONDS + 1 ||
    !grant.permissions.includes(permission)
  ) {
    return reject('Storage grant denied');
  }
  return grant;
}
