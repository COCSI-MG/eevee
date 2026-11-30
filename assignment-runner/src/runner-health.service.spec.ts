import { RunnerHealthService } from "./runner-health.service";
import { createServer } from "node:net";

it("requires both queue connectivity and Kubernetes access and caches the result", async () => {
  const redis = {
    status: "ready",
    info: jest.fn(async () => "redis_version:synthetic"),
  };
  const kubernetes = { checkReadiness: jest.fn(async () => {}) };
  const service = new RunnerHealthService(
    { client: Promise.resolve(redis) } as any,
    kubernetes as any,
  );
  expect(await service.ready()).toBe(true);
  expect(await service.ready()).toBe(true);
  expect(kubernetes.checkReadiness).toHaveBeenCalledTimes(1);
  expect(redis.info).toHaveBeenCalledTimes(1);
});

it("serves a real bounded 503 response for an unavailable runner and closes its listener", async () => {
  const previous = process.env.RUNNER_HEALTH_PORT;
  const reservation = createServer();
  await new Promise<void>((resolve) =>
    reservation.listen(0, "127.0.0.1", resolve),
  );
  const port = (reservation.address() as { port: number }).port;
  await new Promise<void>((resolve) => reservation.close(() => resolve()));
  process.env.RUNNER_HEALTH_PORT = String(port);
  const service = new RunnerHealthService(
    { client: Promise.resolve({ status: "end" }) } as any,
    {} as any,
  );
  try {
    await service.onModuleInit();
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect((await fetch(`http://127.0.0.1:${port}/other`)).status).toBe(404);
  } finally {
    await service.onModuleDestroy();
    if (previous === undefined) delete process.env.RUNNER_HEALTH_PORT;
    else process.env.RUNNER_HEALTH_PORT = previous;
  }
});
it("does not claim readiness when the queue or Kubernetes is unavailable", async () => {
  const kube = {
    checkReadiness: jest.fn(async () => {
      throw Error("private transport detail");
    }),
  };
  const client = { status: "ready", info: async () => "ok" };
  const service = new RunnerHealthService(
    { client: Promise.resolve(client) } as any,
    kube as any,
  );
  expect(await service.ready()).toBe(false);
  const offline = new RunnerHealthService(
    { client: Promise.resolve({ status: "end" }) } as any,
    kube as any,
  );
  expect(await offline.ready()).toBe(false);
});
