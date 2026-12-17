import type { ExecutionSourceSnapshot } from "@eevee/execution-contracts";
import {
  issueFileStorageGrant,
  isFileStorageDigest,
  isEeveeAssignmentStorageScope,
} from "@cocsi-mg/eevee-file-storage";

export function workerSourceAccess(snapshot: ExecutionSourceSnapshot) {
  const secret = process.env.EEVEE_STORAGE_SIGNING_SECRET;
  const endpoint = process.env.EEVEE_WORKER_STORAGE_URL;
  if (!endpoint || !secret || secret.length < 32)
    throw new Error("Worker source storage is not configured");
  if (
    !isEeveeAssignmentStorageScope(snapshot.scope) ||
    !isFileStorageDigest(snapshot.id) ||
    !["preview", "submission", "answer-key"].includes(snapshot.kind) ||
    snapshot.scope.endsWith("-answer-key") !== (snapshot.kind === "answer-key")
  ) {
    throw new Error("Invalid worker source snapshot");
  }
  const url = new URL(endpoint);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid worker source storage URL");
  }

  return {
    ...snapshot,
    url: url.origin,
    token: issueFileStorageGrant({
      secret,
      scope: snapshot.scope,
      snapshotId: snapshot.id,
      permissions: ["read"],
    }),
  };
}
