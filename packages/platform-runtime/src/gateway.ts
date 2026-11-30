import { digest } from './canonical';
import { PROTOCOL, TERMINAL_STATUSES } from './constants';
import { createStatusError, throwStatusError } from './errors';
import { appendEvent, createExecutionEvent } from './events';
import { keyFor, requestClaimKey } from './keys';
import { artifactScope, isSameScope, jobName } from './scope';
import { verify } from './signing';
import type {
  ExecutionCommand,
  ExecutionGateway,
  ExecutionRecord,
  GatewayOptions,
} from './types';

/**
 * Trusted ingress for signed application commands. Each request is verified,
 * claimed once (replays fail with 409) and then accepted, read or cancelled
 * strictly within the scope that created the execution.
 */
export function createGateway({
  applications,
  state,
  queue,
  now = Date.now,
}: GatewayOptions): ExecutionGateway {
  function assertOwnedBy(
    record: ExecutionRecord | null,
    command: ExecutionCommand,
  ): asserts record is ExecutionRecord {
    if (!isSameScope(record, command)) {
      throwStatusError(404, 'Execution is not available in this scope');
    }
  }

  async function accept(
    command: ExecutionCommand,
    envelope: any,
    key: string,
  ): Promise<ExecutionRecord> {
    const record: ExecutionRecord = {
      protocol: PROTOCOL,
      application: command.application,
      realm: command.realm,
      subject: command.subject,
      module: command.module,
      resource: command.resource,
      executionId: command.executionId,
      status: 'pending',
      acceptedAt: now(),
      commandDigest: digest(command),
      jobName: jobName(command.application, command.executionId),
      artifactScope: artifactScope(
        command.application,
        command.realm,
        command.subject,
        command.resource,
        command.module,
      ),
      events: [],
    };
    record.events.push(createExecutionEvent(record, 'pending', now()));
    if (!(await state.create(key, record))) {
      throwStatusError(409, 'Execution identifier already reserved');
    }
    try {
      await queue.add(envelope, record.jobName);
    } catch (error) {
      throw createStatusError(
        'Queue acceptance is uncertain; inspect the same execution before retrying',
        { status: 503, executionId: record.executionId, cause: error },
      );
    }
    return record;
  }

  async function cancel(
    command: ExecutionCommand,
    envelope: any,
    key: string,
    current: ExecutionRecord,
  ): Promise<ExecutionRecord> {
    let record = current;
    if (record.status === 'pending') {
      const cancelled = await state.transition(key, ['pending'], {
        status: 'cancelled',
        events: appendEvent(record, 'cancelled', now()),
      });
      if (cancelled) return cancelled;
      // A dispatcher may have claimed pending -> running after our read.
      // Preserve this cancellation intent instead of returning running unchanged.
      const reread = await state.get(key);
      assertOwnedBy(reread, command);
      if (TERMINAL_STATUSES.includes(reread.status)) return reread;
      record = reread;
    }
    const cancelling = await state.transition(key, ['running'], {
      status: 'cancelling',
      cancelRequested: true,
      events: appendEvent(record, 'cancelling', now()),
    });
    const confirmed = cancelling ?? (await state.get(key));
    assertOwnedBy(confirmed, command);
    if (TERMINAL_STATUSES.includes(confirmed.status)) return confirmed;
    if (confirmed.status !== 'cancelling') {
      throwStatusError(503, 'Cancellation state has not been confirmed');
    }
    try {
      await queue.cancel(confirmed.jobName, envelope);
    } catch (error) {
      throw createStatusError(
        'Cancellation has not been confirmed; inspect the same execution',
        { status: 503, executionId: confirmed.executionId, cause: error },
      );
    }
    const latest = (await state.get(key))!;
    const cancelled = await state.transition(key, ['cancelling'], {
      status: 'cancelled',
      events: appendEvent(latest, 'cancelled', now()),
    });
    return cancelled ?? latest;
  }

  async function handle(envelope: any): Promise<ExecutionRecord> {
    const command: ExecutionCommand = verify(envelope, applications, now());
    const requestTtl = Math.max(1, command.expiresAt - now());
    if (!(await state.claim(requestClaimKey(command), requestTtl))) {
      throwStatusError(409, 'Application request replayed');
    }
    const key = keyFor(command);
    if (command.operation === 'execute') {
      return accept(command, envelope, key);
    }
    const record = await state.get(key);
    assertOwnedBy(record, command);
    if (command.operation === 'read') return record;
    if (TERMINAL_STATUSES.includes(record.status)) return record;
    return cancel(command, envelope, key, record);
  }

  return { handle };
}
