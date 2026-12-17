jest.mock("./cluster-client", () => ({
  ClusterClient: jest.fn().mockImplementation(() => ({})),
  clusterConfig: {
    fromKubeconfig: jest.fn(() => ({})),
    getInCluster: jest.fn(() => ({})),
  },
}));
import { KubernetesService } from "./kubernetes.service";

const initial = {
  body: { metadata: { uid: "original-uid" }, status: { active: 1 } },
};
const missing = () =>
  Object.assign(new Error("Not found"), { statusCode: 404 });
function setup() {
  const service = new KubernetesService();
  const get = jest.fn().mockResolvedValue(initial);
  const remove = jest.fn().mockResolvedValue({});
  const post = jest.fn().mockResolvedValue(initial);
  const jobs = Object.assign(
    jest.fn(() => ({ get, delete: remove })),
    { post },
  );
  (service as any).client = {
    apis: { batch: { v1: { namespaces: () => ({ jobs }) } } },
  };
  const pods = jest.spyOn(service, "getJobPods").mockResolvedValue([]);
  return { service, get, remove, post, pods };
}
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("does not confirm a missing Job while creation may still be in flight", async () => {
  const { service, get, remove } = setup();
  get.mockRejectedValue(missing());
  await expect(service.deleteJobAndPodsStrict("worker")).rejects.toMatchObject({
    code: "CANCELLATION_UNCONFIRMED",
  });
  expect(remove).not.toHaveBeenCalled();
});
it.each([403, 503])("propagates read error %i", async (statusCode) => {
  const { service, get, remove } = setup();
  const error = Object.assign(new Error("API failure"), { statusCode });
  get.mockRejectedValue(error);
  await expect(service.deleteJobAndPodsStrict("worker")).rejects.toBe(error);
  expect(remove).not.toHaveBeenCalled();
});
it("propagates delete Forbidden instead of reporting successful cancellation", async () => {
  const { service, remove } = setup();
  const error = Object.assign(new Error("Forbidden"), { statusCode: 403 });
  remove.mockRejectedValue(error);
  await expect(service.deleteJobAndPodsStrict("worker")).rejects.toBe(error);
});
it("uses foreground and UID precondition, then waits for Job and Pods to disappear", async () => {
  jest.useFakeTimers();
  const { service, get, remove, pods } = setup();
  get
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce(initial)
    .mockRejectedValue(missing());
  pods
    .mockResolvedValueOnce([{ status: { phase: "Running" } }])
    .mockResolvedValue([]);
  let settled = false;
  const result = service.deleteJobAndPodsStrict("worker").then(() => {
    settled = true;
  });
  await jest.advanceTimersByTimeAsync(0);
  expect(settled).toBe(false);
  expect(remove).toHaveBeenCalledWith({
    qs: { propagationPolicy: "Foreground" },
    body: {
      propagationPolicy: "Foreground",
      preconditions: { uid: "original-uid" },
    },
  });
  await jest.advanceTimersByTimeAsync(200);
  await result;
  expect(jest.getTimerCount()).toBe(0);
});
it("does not confirm a replacement Job under the same name", async () => {
  const { service, get } = setup();
  get
    .mockResolvedValueOnce(initial)
    .mockResolvedValue({ body: { metadata: { uid: "new-uid" } } });
  await expect(service.deleteJobAndPodsStrict("worker")).rejects.toMatchObject({
    code: "CANCELLATION_UNCONFIRMED",
  });
});
it("can confirm a terminal Job only when all remaining Pods are terminal", async () => {
  const { service, get, pods } = setup();
  get.mockResolvedValueOnce(initial).mockResolvedValue({
    body: {
      metadata: { uid: "original-uid" },
      status: { conditions: [{ type: "Failed", status: "True" }] },
    },
  });
  pods.mockResolvedValue([{ status: { phase: "Failed" } }]);
  await expect(
    service.deleteJobAndPodsStrict("worker"),
  ).resolves.toBeUndefined();
});
it("bounds hung API reads and rejects without false confirmation", async () => {
  jest.useFakeTimers();
  const { service, get } = setup();
  get.mockImplementation(() => new Promise(() => {}));
  const result = service
    .deleteJobAndPodsStrict("worker", 100)
    .catch((error) => error);
  await jest.advanceTimersByTimeAsync(100);
  expect(await result).toMatchObject({ code: "CANCELLATION_UNCONFIRMED" });
  expect(jest.getTimerCount()).toBe(0);
});
it("runs the trusted after-create guard immediately after actual creation, before seed publication", async () => {
  const { service, post } = setup();
  const seed = jest.spyOn(service, "createConfigMap").mockResolvedValue({});
  const marker = Object.assign(new Error("cancelled"), {
    cancelledConfirmed: true,
  });
  const afterCreate = jest.fn(async () => {
    expect(post).toHaveBeenCalledTimes(1);
    throw marker;
  });
  await expect(
    service.createAndWaitForJobCompletion("worker", "image", [], {
      afterCreate,
      seedSql: { content: "SELECT 1", targetPath: "/tmp/seed.sql" },
      initContainers: [{ name: "eevee-worker-bootstrap", image: "fixture" }],
      sharedEmptyDir: {
        volumeName: "fixture",
        mounts: [{ mountPath: "/tmp" }],
      },
    }),
  ).rejects.toBe(marker);
  expect(seed).not.toHaveBeenCalled();
  expect(afterCreate).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(post.mock.calls[0][0])).not.toContain("afterCreate");
});

it("does not mistake an empty read response for a confirmed HTTP 404", async () => {
  const { service, get } = setup();
  get.mockResolvedValueOnce(initial).mockResolvedValue(undefined);
  await expect(service.deleteJobAndPodsStrict("worker")).rejects.toMatchObject({
    code: "CANCELLATION_UNCONFIRMED",
  });
});

it("propagates network failure during foreground deletion without confirmation", async () => {
  const { service, remove } = setup();
  const error = Object.assign(new Error("Connection reset"), {
    code: "ECONNRESET",
  });
  remove.mockRejectedValue(error);
  await expect(service.deleteJobAndPodsStrict("worker")).rejects.toBe(error);
});
