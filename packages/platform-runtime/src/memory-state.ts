import type { ExecutionRecord, ExecutionState } from './types';

function uniqueByEventId(events: any[]): any[] {
  const seen = new Set<unknown>();
  return events.filter((event) => {
    if (seen.has(event.eventId)) return false;
    seen.add(event.eventId);
    return true;
  });
}

/**
 * In-process `ExecutionState` for tests and single-process use. Records are
 * cloned on the way in and out. When a transition patch carries `events`,
 * they are merged with the stored events (deduplicated by `eventId`) so that
 * concurrent transitions built from stale snapshots never lose events.
 */
export function createMemoryState(): ExecutionState {
  const records = new Map<string, ExecutionRecord>();
  const claimExpirations = new Map<string, number>();
  return {
    async claim(key, ttl) {
      const currentTime = Date.now();
      if ((claimExpirations.get(key) ?? 0) > currentTime) return false;
      claimExpirations.set(key, currentTime + ttl);
      return true;
    },
    async create(key, value) {
      if (records.has(key)) return false;
      records.set(key, structuredClone(value));
      return true;
    },
    async get(key) {
      return structuredClone(records.get(key) ?? null);
    },
    async transition(key, allowed, patch) {
      const previous = records.get(key);
      if (!previous || !allowed.includes(previous.status)) return null;
      const next = { ...previous, ...structuredClone(patch) };
      if (patch.events) {
        next.events = uniqueByEventId([
          ...(previous.events ?? []),
          ...patch.events,
        ]);
      }
      records.set(key, next);
      return structuredClone(next);
    },
  };
}
