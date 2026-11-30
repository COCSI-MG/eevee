import { randomUUID } from 'node:crypto';
import { PROTOCOL } from './constants';
import type { ExecutionEvent, ExecutionRecord } from './types';

/** Builds the `execution.<status>.v1` event for a record's scope. */
export function createExecutionEvent(
  record: ExecutionRecord,
  status: string,
  now: number,
): ExecutionEvent {
  return {
    protocol: PROTOCOL,
    version: 1,
    eventId: randomUUID(),
    application: record.application,
    realm: record.realm,
    subject: record.subject,
    module: record.module,
    resource: record.resource,
    executionId: record.executionId,
    name: `execution.${status}.v1`,
    occurredAt: new Date(now).toISOString(),
  };
}

/** Returns the record's events followed by a new event for `status`. */
export function appendEvent(
  record: ExecutionRecord,
  status: string,
  now: number,
): ExecutionEvent[] {
  return [...record.events, createExecutionEvent(record, status, now)];
}
