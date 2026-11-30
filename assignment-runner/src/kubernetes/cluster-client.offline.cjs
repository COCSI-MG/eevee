// Native Node fixture: no Kubernetes API, personal kubeconfig or serviceaccount
// files are contacted. Jest invokes this with ts-node's transpile-only hook.
const assert = require("node:assert/strict");
const official = require("@kubernetes/client-node");
const { ClusterClient } = require(process.argv[2] ?? "./cluster-client.ts");

async function main() {
  assert.ok(Number(process.versions.node.split(".")[0]) >= 22);
  for (const name of ["KubeConfig", "CoreV1Api", "BatchV1Api"])
    assert.equal(typeof official[name], "function");
  const prototype = official.KubeConfig.prototype;
  const original = {
    local: prototype.loadFromDefault,
    cluster: prototype.loadFromCluster,
    make: prototype.makeApiClient,
  };
  try {
    for (const inCluster of [false, true]) {
      if (inCluster) {
        process.env.KUBERNETES_SERVICE_HOST = "synthetic-cluster.example.test";
        process.env.KUBERNETES_SERVICE_PORT = "443";
      } else {
        delete process.env.KUBERNETES_SERVICE_HOST;
        delete process.env.KUBERNETES_SERVICE_PORT;
      }
      let local = 0,
        cluster = 0,
        made = 0;
      prototype.loadFromDefault = () => {
        local++;
      };
      prototype.loadFromCluster = () => {
        cluster++;
      };
      const clients = {
        core: { listNamespacedPod: async () => ({ items: [] }) },
        batch: {
          readNamespacedJob: async () => ({ metadata: { name: "worker" } }),
        },
      };
      prototype.makeApiClient = (kind) => {
        made++;
        return kind === official.CoreV1Api ? clients.core : clients.batch;
      };
      const adapter = new ClusterClient();
      assert.equal(local + cluster + made, 0);
      await adapter.apis.batch.v1.namespaces("synthetic").jobs("worker").get();
      await adapter.api.v1.namespaces("synthetic").pods.get();
      assert.equal(local, inCluster ? 0 : 1);
      assert.equal(cluster, inCluster ? 1 : 0);
      assert.equal(made, 2);
    }
  } finally {
    prototype.loadFromDefault = original.local;
    prototype.loadFromCluster = original.cluster;
    prototype.makeApiClient = original.make;
    delete process.env.KUBERNETES_SERVICE_HOST;
    delete process.env.KUBERNETES_SERVICE_PORT;
  }

  const requests = [],
    responses = [];
  let waitForAbort = false;
  const httpApi = official.wrapHttpLibrary({
    async send(context) {
      requests.push(context);
      assert.equal(
        new URL(context.getUrl()).origin,
        "https://synthetic-cluster.example.test",
      );
      if (waitForAbort) {
        return await new Promise((_resolve, reject) => {
          const signal = context.getSignal();
          assert.ok(signal, "transport receives an actual abort signal");
          if (signal.aborted) reject(signal.reason);
          else
            signal.addEventListener("abort", () => reject(signal.reason), {
              once: true,
            });
        });
      }
      const value = responses.shift();
      assert.ok(
        value,
        "every offline request has an explicit fixture response",
      );
      const text =
        typeof value.body === "string"
          ? value.body
          : JSON.stringify(value.body);
      return new official.ResponseContext(
        value.status ?? 200,
        { "content-type": value.contentType ?? "application/json" },
        {
          text: async () => text,
          binary: async () => Buffer.from(text),
          stream: () => null,
        },
      );
    },
  });
  const config = official.createConfiguration({
    baseServer: new official.ServerConfiguration(
      "https://synthetic-cluster.example.test",
      {},
    ),
    httpApi,
    promiseMiddleware: [
      {
        pre: async (context) => {
          context.setHeaderParam("X-Synthetic-Existing", "preserved");
          return context;
        },
        post: async (context) => context,
      },
    ],
  });
  const clients = {
    core: new official.CoreV1Api(config),
    batch: new official.BatchV1Api(config),
  };
  const adapter = new ClusterClient({ clients });
  const manifest = {
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: { name: "worker" },
    spec: {
      template: {
        spec: {
          restartPolicy: "Never",
          containers: [
            { name: "worker", image: "synthetic/image:never-pulled" },
          ],
        },
      },
    },
  };
  responses.push({
    status: 201,
    body: {
      ...manifest,
      metadata: { ...manifest.metadata, uid: "synthetic-uid" },
    },
  });
  const created = await adapter.apis.batch.v1
    .namespaces("synthetic")
    .jobs.post({ body: manifest });
  assert.equal(created.body.metadata.uid, "synthetic-uid");
  assert.equal(requests[0].getHttpMethod(), "POST");
  assert.equal(
    new URL(requests[0].getUrl()).pathname,
    "/apis/batch/v1/namespaces/synthetic/jobs",
  );
  assert.deepEqual(JSON.parse(requests[0].getBody()), manifest);
  responses.push({
    body: { apiVersion: "v1", kind: "Status", status: "Success" },
  });
  await adapter.apis.batch.v1
    .namespaces("synthetic")
    .jobs("worker")
    .delete({
      qs: { propagationPolicy: "Foreground" },
      body: {
        propagationPolicy: "Foreground",
        preconditions: { uid: "synthetic-uid" },
      },
    });
  assert.equal(requests[1].getHttpMethod(), "DELETE");
  assert.equal(
    new URL(requests[1].getUrl()).searchParams.get("propagationPolicy"),
    "Foreground",
  );
  assert.deepEqual(JSON.parse(requests[1].getBody()).preconditions, {
    uid: "synthetic-uid",
  });
  responses.push({ body: { apiVersion: "v1", kind: "PodList", items: [] } });
  assert.deepEqual(
    (
      await adapter.api.v1
        .namespaces("synthetic")
        .pods.get({ qs: { labelSelector: "job-name=worker" } })
    ).body.items,
    [],
  );
  assert.equal(
    new URL(requests[2].getUrl()).searchParams.get("labelSelector"),
    "job-name=worker",
  );
  responses.push({ body: "synthetic stdout\n", contentType: "text/plain" });
  assert.deepEqual(
    await adapter.api.v1
      .namespaces("synthetic")
      .pods("worker-pod")
      .log.get({ qs: { container: "worker", pretty: "true" } }),
    { body: "synthetic stdout\n" },
  );
  assert.equal(
    new URL(requests[3].getUrl()).pathname,
    "/api/v1/namespaces/synthetic/pods/worker-pod/log",
  );
  assert.equal(
    new URL(requests[3].getUrl()).searchParams.get("container"),
    "worker",
  );
  for (const code of [403, 404]) {
    responses.push({
      status: code,
      body: {
        apiVersion: "v1",
        kind: "Status",
        status: "Failure",
        code,
        message: "Synthetic API denial",
      },
    });
    await assert.rejects(
      () => adapter.apis.batch.v1.namespaces("synthetic").jobs("worker").get(),
      (error) => error.code === code && error.statusCode === code,
    );
  }
  waitForAbort = true;
  const timeoutAdapter = new ClusterClient({
    clients,
    config: { timeout: 20 },
  });
  const guard = setTimeout(() => {
    throw new Error("Synthetic abort did not complete");
  }, 2000);
  try {
    await assert.rejects(
      () =>
        timeoutAdapter.api.v1
          .namespaces("synthetic")
          .configmaps("diagnostics")
          .get(),
      (error) => error.name === "TimeoutError",
    );
  } finally {
    clearTimeout(guard);
  }
  assert.equal(requests[6].getSignal().aborted, true);
  assert.ok(
    requests.every(
      (request) => request.getHeaders()["X-Synthetic-Existing"] === "preserved",
    ),
  );
  process.stdout.write(
    JSON.stringify({
      officialClient: true,
      credentialSources: 2,
      offlineRequests: requests.length,
      timeoutAborted: true,
    }),
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
