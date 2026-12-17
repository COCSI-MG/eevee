import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { ClusterClient, clusterConfig } from "./cluster-client";

function mockClients() {
  return {
    core: {
      readNamespacedPod: jest
        .fn()
        .mockResolvedValue({ metadata: { name: "synthetic-pod" } }),
      listNamespacedPod: jest
        .fn()
        .mockResolvedValue({
          items: [{ metadata: { name: "synthetic-pod" } }],
        }),
      createNamespacedPod: jest
        .fn()
        .mockResolvedValue({ metadata: { name: "synthetic-pod" } }),
      deleteNamespacedPod: jest.fn().mockResolvedValue({ status: "Success" }),
      readNamespacedPodLog: jest.fn().mockResolvedValue("synthetic logs\n"),
      readNamespacedConfigMap: jest
        .fn()
        .mockResolvedValue({ data: { "snapshot.json": "{}" } }),
      listNamespacedConfigMap: jest.fn().mockResolvedValue({ items: [] }),
      createNamespacedConfigMap: jest
        .fn()
        .mockResolvedValue({ metadata: { name: "synthetic-config" } }),
      deleteNamespacedConfigMap: jest
        .fn()
        .mockResolvedValue({ status: "Success" }),
    },
    batch: {
      readNamespacedJob: jest
        .fn()
        .mockResolvedValue({
          metadata: { name: "synthetic-job", uid: "original-uid" },
        }),
      listNamespacedJob: jest.fn().mockResolvedValue({ items: [] }),
      createNamespacedJob: jest
        .fn()
        .mockResolvedValue({ metadata: { name: "synthetic-job" } }),
      deleteNamespacedJob: jest.fn().mockResolvedValue({ status: "Success" }),
    },
  };
}

describe("ClusterClient official Kubernetes adapter", () => {
  it("keeps official dependency and credential reads lazy during service construction", () => {
    const local = new ClusterClient({
      config: clusterConfig.fromKubeconfig(),
      version: "1.13",
    });
    const cluster = new ClusterClient({ config: clusterConfig.getInCluster() });
    expect(typeof local.api.v1.namespaces).toBe("function");
    expect(typeof cluster.apis.batch.v1.namespaces).toBe("function");
  });

  it("maps Job CRUD to object parameters while retaining foreground UID preconditions and body envelopes", async () => {
    const clients = mockClients(),
      adapter = new ClusterClient({ clients });
    const jobs = adapter.apis.batch.v1.namespaces("synthetic").jobs;
    const manifest = {
      apiVersion: "batch/v1",
      kind: "Job",
      metadata: { name: "synthetic-job" },
    };
    expect(await jobs.post({ body: manifest })).toEqual({
      body: { metadata: { name: "synthetic-job" } },
    });
    expect(clients.batch.createNamespacedJob).toHaveBeenCalledWith({
      namespace: "synthetic",
      body: manifest,
    });
    await jobs("synthetic-job").get();
    expect(clients.batch.readNamespacedJob).toHaveBeenCalledWith({
      namespace: "synthetic",
      name: "synthetic-job",
    });
    const body = {
      propagationPolicy: "Foreground",
      preconditions: { uid: "original-uid" },
    };
    await jobs("synthetic-job").delete({
      qs: { propagationPolicy: "Foreground", gracePeriodSeconds: 10 },
      body,
    });
    expect(clients.batch.deleteNamespacedJob).toHaveBeenCalledWith({
      namespace: "synthetic",
      name: "synthetic-job",
      propagationPolicy: "Foreground",
      gracePeriodSeconds: 10,
      body,
    });
    expect(body.preconditions.uid).toBe("original-uid");
  });

  it("maps pod list/log and configmap methods without allowing query fields to replace bound namespace/name", async () => {
    const clients = mockClients(),
      adapter = new ClusterClient({ clients });
    const resources = adapter.api.v1.namespaces("synthetic");
    expect(
      await resources.pods.get({
        qs: { namespace: "foreign", labelSelector: "job-name=synthetic-job" },
      }),
    ).toEqual({ body: { items: [{ metadata: { name: "synthetic-pod" } }] } });
    expect(clients.core.listNamespacedPod).toHaveBeenCalledWith({
      namespace: "synthetic",
      labelSelector: "job-name=synthetic-job",
    });
    expect(
      await resources
        .pods("synthetic-pod")
        .log.get({
          qs: {
            namespace: "foreign",
            name: "foreign-pod",
            container: "worker",
            pretty: "true",
            tailLines: 15,
          },
        }),
    ).toEqual({ body: "synthetic logs\n" });
    expect(clients.core.readNamespacedPodLog).toHaveBeenCalledWith({
      namespace: "synthetic",
      name: "synthetic-pod",
      container: "worker",
      pretty: "true",
      tailLines: 15,
    });
    const manifest = {
      metadata: { name: "synthetic-config" },
      data: { "snapshot.json": "{}" },
    };
    await resources.configmaps.post({ body: manifest });
    await resources.configmaps("synthetic-config").get();
    await resources.configmaps("synthetic-config").delete();
    expect(clients.core.createNamespacedConfigMap).toHaveBeenCalledWith({
      namespace: "synthetic",
      body: manifest,
    });
    expect(clients.core.readNamespacedConfigMap).toHaveBeenCalledWith({
      namespace: "synthetic",
      name: "synthetic-config",
    });
    expect(clients.core.deleteNamespacedConfigMap).toHaveBeenCalledWith({
      namespace: "synthetic",
      name: "synthetic-config",
      body: undefined,
    });
  });

  it("retains numeric API status for strict cancellation without treating transport codes as HTTP statuses", async () => {
    const clients = mockClients(),
      adapter = new ClusterClient({ clients });
    for (const code of [403, 404, 503]) {
      const error = Object.assign(new Error("Synthetic API error"), { code });
      clients.batch.readNamespacedJob.mockRejectedValueOnce(error);
      await expect(
        adapter.apis.batch.v1.namespaces("synthetic").jobs("worker").get(),
      ).rejects.toBe(error);
      expect((error as any).statusCode).toBe(code);
    }
    const transport = Object.assign(new Error("Synthetic connection failure"), {
      code: "ENOTFOUND",
    });
    clients.batch.readNamespacedJob.mockRejectedValueOnce(transport);
    await expect(
      adapter.apis.batch.v1.namespaces("synthetic").jobs("worker").get(),
    ).rejects.toBe(transport);
    expect(transport).not.toHaveProperty("statusCode");
    const frozen = Object.freeze(
      Object.assign(new Error("Synthetic frozen missing resource"), {
        code: 404,
      }),
    );
    clients.batch.readNamespacedJob.mockRejectedValueOnce(frozen);
    await expect(
      adapter.apis.batch.v1.namespaces("synthetic").jobs("worker").get(),
    ).rejects.toMatchObject({ statusCode: 404, cause: frozen });
  });

  it("validates real official-client import, request serialization, credential-source choice, errors and aborts on the current Node runtime", () => {
    // Jest 29's CommonJS VM cannot load this ESM dependency. The child uses the
    // same Node runtime and production adapter with only synthetic transports.
    const result = spawnSync(
      process.execPath,
      [
        "-r",
        "ts-node/register/transpile-only",
        join(__dirname, "cluster-client.offline.cjs"),
      ],
      {
        cwd: resolve(__dirname, "../.."),
        encoding: "utf8",
        timeout: 15000,
        maxBuffer: 1024 * 1024,
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
          NODE_ENV: "test",
        },
      },
    );
    if (result.status !== 0 || result.error)
      throw new Error(
        `Offline official-client fixture failed: ${result.error?.message ?? ""}\n${result.stdout}\n${result.stderr}`,
      );
    expect(JSON.parse(result.stdout.trim())).toEqual({
      officialClient: true,
      credentialSources: 2,
      offlineRequests: 7,
      timeoutAborted: true,
    });
  });

  it("rejects unusable timeout configuration before loading any credentials", () => {
    for (const timeout of [0, -1, NaN, Infinity, 1.5, 0x100000000])
      expect(() => new ClusterClient({ config: { timeout } })).toThrow(
        "timeout",
      );
  });
});
