import { createHmac, timingSafeEqual } from 'node:crypto';
import { canonical } from './canonical';
import { validateCommand } from './command';
import {
  CLOCK_SKEW_MS,
  DEFAULT_MAX_ENVELOPE_BYTES,
  MIN_SIGNING_KEY_LENGTH,
} from './constants';
import { throwStatusError } from './errors';
import type {
  ApplicationProfile,
  ExecutionCommand,
  SignedEnvelope,
} from './types';

function hmacSha256(key: string, command: ExecutionCommand) {
  return createHmac('sha256', key).update(canonical(command));
}

function isUsableKey(key: unknown): key is string {
  return typeof key === 'string' && key.length >= MIN_SIGNING_KEY_LENGTH;
}

/**
 * Validates a command and wraps it in an envelope signed with the
 * application's key (HMAC-SHA256 over the canonical command, hex encoded).
 */
export function sign(command: any, key: string): any {
  validateCommand(command);
  if (!isUsableKey(key)) {
    throwStatusError(503, 'Application signing key is not configured');
  }
  const envelope: SignedEnvelope = {
    command,
    signature: hmacSha256(key, command).digest('hex'),
  };
  return envelope;
}

/**
 * Verifies a signed envelope against the trusted application registry and
 * returns its command. Checks, in order: protocol shape, registration of
 * application/realm/module, granted operation, key configuration, size limit,
 * request lifetime, signature and, for `execute`, the worker capability.
 */
export function verify(
  envelope: any,
  applications: Record<string, ApplicationProfile>,
  now: number = Date.now(),
): any {
  const command = validateCommand(envelope?.command);
  const profile = applications[command.application];
  if (
    !profile ||
    profile.realm !== command.realm ||
    !Array.isArray(profile.modules) ||
    !profile.modules.includes(command.module)
  ) {
    throwStatusError(403, 'Unregistered application/realm/module');
  }
  if (!profile.operations?.includes(command.operation)) {
    throwStatusError(403, 'Operation not granted to application');
  }
  if (!isUsableKey(profile.key)) {
    throwStatusError(503, 'Trusted application key is not configured');
  }
  const maxBytes = profile.maxBytes ?? DEFAULT_MAX_ENVELOPE_BYTES;
  if (Buffer.byteLength(canonical(command)) > maxBytes) {
    throwStatusError(413, 'Execution envelope exceeds application limit');
  }
  if (command.issuedAt > now + CLOCK_SKEW_MS || command.expiresAt <= now) {
    throwStatusError(401, 'Expired or future application request');
  }
  const actualSignature = Buffer.from(envelope.signature ?? '', 'hex');
  const expectedSignature = hmacSha256(profile.key, command).digest();
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    throwStatusError(403, 'Invalid application signature');
  }
  if (
    command.operation === 'execute' &&
    !profile.workerTypes?.includes(command.workerType as string)
  ) {
    throwStatusError(403, 'Worker capability not granted');
  }
  return command;
}
