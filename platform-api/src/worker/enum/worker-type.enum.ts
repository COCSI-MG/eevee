export enum WorkerType {
  NODE_DEFAULT = 'node_default',
  JAVASCRIPT_DEFAULT = 'javascript_default',
  NODE_NESTJS = 'node_nestjs',
  NODE_REACTJS_CYPRESS = 'node_reactjs_cypress',
  NODE_GRPCJS = 'node_grpcjs',
  NODE_NEXTJS_CYPRESS = 'node_nextjs_cypress',
  NODE_DEFAULT_POSTGRESQL = 'node_default_postgresql',
  NODE_NESTJS_POSTGRESQL = 'node_nestjs_postgresql',
  NODE_TERAORM = 'node_teraorm',
  PYTHON_DEFAULT = 'python_default',
}

/** Preserve historical DB values while executing them with the current profile. */
export function canonicalWorkerType(value: string): WorkerType {
  return (
    value === 'node_react' ? WorkerType.NODE_REACTJS_CYPRESS : value
  ) as WorkerType;
}
