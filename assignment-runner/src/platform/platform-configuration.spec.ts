import { PlatformExecutionService } from "./platform-execution.service";
jest.mock("../worker/worker.service", () => ({ WorkerService: class {} }));
describe("trusted application configuration", () => {
  const old = { ...process.env };
  afterEach(() => {
    for (const key of Object.keys(process.env))
      if (!(key in old)) delete process.env[key];
    Object.assign(process.env, old);
  });
  const profile = (application: string, keyEnv: string) => ({
    application,
    realm: application,
    keyEnv,
    modules: ["batch"],
    operations: ["execute", "read", "cancel"],
    workerTypes: ["node_default"],
  });
  it("does not start ingress or inspect keys when disabled", async () => {
    delete process.env.EEVEE_PLATFORM_GATEWAY_ENABLED;
    const s = new PlatformExecutionService({} as any, {} as any);
    await s.onModuleInit();
    expect((s as any).server).toBeUndefined();
  });
  it("rejects reused cross-application keys before listening", async () => {
    process.env.EEVEE_PLATFORM_GATEWAY_ENABLED = "true";
    process.env.SYNTHETIC_KEY_A = process.env.SYNTHETIC_KEY_B =
      "synthetic-configuration-only-key-32-characters";
    process.env.EEVEE_PLATFORM_APPLICATIONS = JSON.stringify([
      profile("eevee", "SYNTHETIC_KEY_A"),
      profile("espeon", "SYNTHETIC_KEY_B"),
    ]);
    const s = new PlatformExecutionService({} as any, {} as any);
    await expect(s.onModuleInit()).rejects.toThrow("distinct");
    expect((s as any).server).toBeUndefined();
  });
  it("rejects unknown worker capabilities before listening", async () => {
    process.env.EEVEE_PLATFORM_GATEWAY_ENABLED = "true";
    process.env.SYNTHETIC_KEY_A =
      "synthetic-configuration-only-key-32-characters";
    process.env.EEVEE_PLATFORM_APPLICATIONS = JSON.stringify([
      {
        ...profile("espeon", "SYNTHETIC_KEY_A"),
        workerTypes: ["arbitrary-image"],
      },
    ]);
    const s = new PlatformExecutionService({} as any, {} as any);
    await expect(s.onModuleInit()).rejects.toThrow("policy");
    expect((s as any).server).toBeUndefined();
  });
});
