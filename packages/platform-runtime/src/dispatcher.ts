import { digest } from './canonical';
import { validateCommand } from './command';
import { DISPATCH_CLAIM_TTL_MS } from './constants';
import { throwStatusError } from './errors';
import { appendEvent } from './events';
import { dispatchClaimKey, keyFor } from './keys';
import { isSameScope } from './scope';
import { verify } from './signing';
import type {
  DispatcherOptions,
  ExecutionDispatcher,
  ExecutionRecord,
  ExecutionScope,
} from './types';

/**
 * Queue consumer side: runs a command only if the gateway accepted exactly
 * this command, at most once per job, and records the terminal outcome
 * without overwriting a cancellation that happened meanwhile.
 */
export function createDispatcher({
  applications,
  state,
  worker,
  now = Date.now,
}: DispatcherOptions): ExecutionDispatcher {
  return async function dispatch(envelope: any) {
    const command = validateCommand(envelope?.command);
    const key = keyFor(command);
    const record = await state.get(key);
    if (
      !isSameScope(record, command) ||
      record.commandDigest !== digest(command)
    ) {
      throwStatusError(
        403,
        'Execution was not accepted by the trusted gateway',
      );
    }
    // Re-verify at acceptance time: the signature must still be valid even if
    // the queue delivers the message after the request expired.
    verify(envelope, applications, record.acceptedAt);
    if (
      !(await state.claim(
        dispatchClaimKey(record.jobName),
        DISPATCH_CLAIM_TTL_MS,
      ))
    ) {
      return record;
    }
    const running = await state.transition(key, ['pending'], {
      status: 'running',
      events: appendEvent(record, 'running', now()),
    });
    if (!running) return await state.get(key);

    const scope: ExecutionScope = {
      application: command.application,
      realm: command.realm,
      subject: command.subject,
      module: command.module,
      resource: command.resource,
      executionId: command.executionId,
      artifactScope: record.artifactScope,
    };
    try {
      const result = await worker.execute(
        record.jobName,
        command.workerType as string,
        command.workerData,
        scope,
      );
      const latest = (await state.get(key))!;
      return (
        (await state.transition(key, ['running', 'cancelling'], {
          status: 'completed',
          result,
          events: appendEvent(latest, 'completed', now()),
        })) ?? latest
      );
    } catch (error) {
      return recordFailure(key, error);
    }
  };

  async function recordFailure(
    key: string,
    error: unknown,
  ): Promise<ExecutionRecord> {
    const latest = (await state.get(key))!;
    if (
      (error as { cancelledConfirmed?: boolean } | null)?.cancelledConfirmed
    ) {
      return (
        (await state.transition(key, ['running', 'cancelling'], {
          status: 'cancelled',
          events: appendEvent(latest, 'cancelled', now()),
        })) ?? latest
      );
    }
    if (latest.status === 'cancelling') return latest;
    return (
      (await state.transition(key, ['running'], {
        status: 'failed',
        error: 'Worker execution failed',
        events: appendEvent(latest, 'failed', now()),
      })) ?? latest
    );
  }
}
