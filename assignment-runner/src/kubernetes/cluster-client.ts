import { createRequire } from "node:module";

// The Node 22 native loader supports this ESM client from CommonJS.
// The dependency and credential configuration remain lazy.
const loadNative = createRequire(__filename);
type ClientKind = "core" | "batch";
type Query = Record<string, unknown>;

/** Thin adapter around the maintained official client; preserves service ports. */
export class ClusterClient {
  readonly api: any;
  readonly apis: any;
  private clients: any;
  private library: any;
  private readonly timeout?: number;

  constructor(
    options: {
      config?: { timeout?: number };
      version?: string;
      clients?: any;
    } = {},
  ) {
    this.timeout = options.config?.timeout;
    if (
      this.timeout !== undefined &&
      (!Number.isSafeInteger(this.timeout) ||
        this.timeout < 1 ||
        this.timeout > 0xffffffff)
    ) {
      throw new TypeError("Invalid Kubernetes request timeout");
    }
    const library = () =>
      (this.library ??= loadNative("@kubernetes/client-node"));
    const clients = () => {
      if (options.clients) return options.clients;
      if (!this.clients) {
        const official = library();
        const config = new official.KubeConfig();
        if (
          process.env.KUBERNETES_SERVICE_HOST &&
          process.env.KUBERNETES_SERVICE_PORT
        )
          config.loadFromCluster();
        else config.loadFromDefault();
        this.clients = {
          core: config.makeApiClient(official.CoreV1Api),
          batch: config.makeApiClient(official.BatchV1Api),
        };
      }
      return this.clients;
    };
    const requestOptions = () =>
      this.timeout === undefined
        ? undefined
        : {
            middlewareMergeStrategy: "append",
            middleware: [
              {
                pre: (context: any) => {
                  const deadline = AbortSignal.timeout(this.timeout!);
                  const existing = context.getSignal();
                  context.setSignal(
                    existing ? AbortSignal.any([existing, deadline]) : deadline,
                  );
                  return new (library().Observable)(Promise.resolve(context));
                },
                post: (context: any) =>
                  new (library().Observable)(Promise.resolve(context)),
              },
            ],
          };
    const call = async (kind: ClientKind, method: string, args: Query) => {
      try {
        const client = clients()[kind],
          settings = requestOptions();
        const result = settings
          ? await client[method](args, settings)
          : await client[method](args);
        // Official object APIs return resources/strings directly; runner callers
        // retain the former client's { body } response shape.
        return { body: result };
      } catch (error) {
        if (error && typeof error === "object") {
          const code = (error as any).code;
          if (
            typeof code === "number" &&
            Number.isInteger(code) &&
            code >= 100 &&
            code <= 599
          ) {
            try {
              Object.assign(error, { statusCode: code });
            } catch {
              throw Object.assign(
                new Error(
                  error instanceof Error
                    ? error.message
                    : "Kubernetes request failed",
                ),
                { cause: error, statusCode: code },
              );
            }
          }
        }
        throw error;
      }
    };
    const collection = (
      kind: ClientKind,
      singular: "Pod" | "ConfigMap" | "Job",
      namespace: string,
    ) => {
      const endpoint: any = (name: string) => ({
        get: () => call(kind, `readNamespaced${singular}`, { namespace, name }),
        delete: (value: any = {}) =>
          call(kind, `deleteNamespaced${singular}`, {
            ...value.qs,
            namespace,
            name,
            body: value.body,
          }),
        log: {
          get: (value: any = {}) =>
            call("core", "readNamespacedPodLog", {
              ...value.qs,
              namespace,
              name,
            }),
        },
      });
      endpoint.get = (value: any = {}) =>
        call(kind, `listNamespaced${singular}`, { ...value.qs, namespace });
      endpoint.post = (value: any) =>
        call(kind, `createNamespaced${singular}`, {
          ...value.qs,
          namespace,
          body: value.body,
        });
      return endpoint;
    };
    const namespaces = (namespace: string) => ({
      jobs: collection("batch", "Job", namespace),
      pods: collection("core", "Pod", namespace),
      configmaps: collection("core", "ConfigMap", namespace),
    });
    this.api = { v1: { namespaces } };
    this.apis = { batch: { v1: { namespaces } } };
  }
}
// Configuration is loaded lazily, not by package import or service construction.
// Projected in-cluster credentials take precedence over workstation kubeconfig.
export const clusterConfig = {
  getInCluster: () => ({}),
  fromKubeconfig: () => ({}),
};
