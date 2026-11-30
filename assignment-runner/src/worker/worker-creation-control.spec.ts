jest.mock("src/kubernetes/kubernetes.service", () => ({
  KubernetesService: class {},
}));
import { WorkerService } from "./worker.service";
import { WorkerType } from "./enum/worker-type.enum";
function setup() {
  const kube = {
    checkIfJobExists: jest.fn().mockResolvedValue(false),
    deleteJob: jest.fn().mockResolvedValue(undefined),
    createAndWaitForJobCompletion: jest
      .fn()
      .mockResolvedValue({ message: "complete" }),
    deleteJobAndPodsStrict: jest.fn().mockResolvedValue(undefined),
  };
  const service = new WorkerService(kube as any);
  jest.spyOn(service, "getStrategy").mockReturnValue({
    workerConfig: {
      imageName: "synthetic",
      srcPath: "/app/src",
      testPath: "/app/test",
    },
    buildWorkerPayload: () => ({ files: {} }),
    buildExecutionJobCommand: () => [],
    processLogResult: (message: string) => ({ message }),
  } as any);
  return { kube, service };
}
it("executes before-create after existence cleanup and prevents the actual create on cancellation", async () => {
  const { kube, service } = setup();
  kube.checkIfJobExists.mockResolvedValue(true);
  const marker = Object.assign(new Error("cancelled before creation"), {
    cancelledConfirmed: true,
  });
  const beforeCreate = jest.fn(async () => {
    expect(kube.deleteJob).toHaveBeenCalledWith("worker");
    throw marker;
  });
  await expect(
    service.createWorkerWithInitContainer(
      "worker",
      WorkerType.NODE_DEFAULT,
      {} as any,
      undefined,
      { beforeCreate },
    ),
  ).rejects.toBe(marker);
  expect(beforeCreate).toHaveBeenCalledTimes(1);
  expect(kube.createAndWaitForJobCompletion).not.toHaveBeenCalled();
});
it("forwards only the trusted after-create callback, never an untrusted payload callback", async () => {
  const { kube, service } = setup();
  const trusted = jest.fn(async () => {});
  const untrusted = jest.fn(async () => {});
  await service.createWorkerWithInitContainer(
    "worker",
    WorkerType.NODE_DEFAULT,
    { afterCreate: untrusted } as any,
    undefined,
    { afterCreate: trusted },
  );
  expect(kube.createAndWaitForJobCompletion.mock.calls[0][3].afterCreate).toBe(
    trusted,
  );
  expect(untrusted).not.toHaveBeenCalled();
});
it("delegates strict cancellation without swallowing failures", async () => {
  const { kube, service } = setup();
  const error = new Error("network");
  kube.deleteJobAndPodsStrict.mockRejectedValue(error);
  await expect(service.cancelWorkerJobStrict("worker")).rejects.toBe(error);
});

it("rejects mismatched scoped job names before touching Kubernetes and labels the trusted namespace", async () => {
  const { kube, service } = setup();
const { jobName, artifactScope, digest } = require("@cocsi-mg/eevee-platform-runtime");
  const scope = {
    application: "espeon",
    realm: "espeon",
    subject: "synthetic-owner",
    module: "sql-lab",
    resource: "synthetic-resource",
    executionId: "12345678-1234-4234-8234-123456789abc",
    artifactScope: artifactScope(
      "espeon",
      "espeon",
      "synthetic-owner",
      "synthetic-resource",
      "sql-lab",
    ),
  };
  await expect(
    service.createWorkerWithInitContainer(
      "foreign",
      WorkerType.NODE_DEFAULT,
      {} as any,
      scope,
    ),
  ).rejects.toThrow("scope");
  expect(kube.checkIfJobExists).not.toHaveBeenCalled();
  await service.createWorkerWithInitContainer(
    jobName(scope.application, scope.executionId),
    WorkerType.NODE_DEFAULT,
    {} as any,
    scope,
  );
  expect(
    kube.createAndWaitForJobCompletion.mock.calls[0][3].podLabels,
  ).toMatchObject({
    "eevee.platform/application": "espeon",
    "eevee.platform/module": "sql-lab",
    "eevee.platform/execution": scope.executionId,
    "eevee.platform/artifact-scope": digest(scope.artifactScope).slice(0, 48),
  });
});
