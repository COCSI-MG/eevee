import { Queue, Worker } from "bullmq";
import { randomUUID } from "node:crypto";
import { createClient, keyFor, COMMAND_QUEUE } from "@cocsi-mg/eevee-platform-runtime";
import { createRedisExecutionState } from "./redis-execution-state";
import { PlatformExecutionService } from "./platform-execution.service";
jest.mock("../worker/worker.service", () => ({ WorkerService: class {} }));
const isolated = process.env.EEVEE_PLATFORM_SYNTHETIC_TEST === "true";
(isolated ? describe : describe.skip)(
  "isolated shared Redis/BullMQ/HTTP execution",
  () => {
    jest.setTimeout(25000);
    it("uses one consumer for two applications and rejects foreign ownership/replay; atomically preserves events", async () => {
      const old = { ...process.env };
      const fixturePort=Number(process.env.EEVEE_SYNTHETIC_REDIS_PORT);
      const fixturePassword=process.env.EEVEE_SYNTHETIC_REDIS_PASSWORD;
      const fixtureMarker=process.env.EEVEE_SYNTHETIC_REDIS_MARKER;
      if(!Number.isInteger(fixturePort)||fixturePort<1||fixturePort>65535||!fixturePassword?.startsWith('synthetic-only-')||!fixtureMarker?.startsWith('synthetic-only-'))throw new Error('An explicit disposable Redis fixture is required');
      const connection = {
        host: "127.0.0.1",
        port: fixturePort,
        password: fixturePassword,
        maxRetriesPerRequest: null,
      };
      const prefix = "synthetic-" + randomUUID();
      const queue = new Queue(COMMAND_QUEUE, { connection, prefix });
      const calls: any[] = [];
      let releaseCreation: (() => void) | undefined;
      let enteredCreation: (() => void) | undefined;
      const creationEntered = new Promise<void>((resolve) => {
        enteredCreation = resolve;
      });
      const creationGate = new Promise<void>((resolve) => {
        releaseCreation = resolve;
      });
      const port = {
        async createWorkerWithInitContainer(
          name: string,
          type: string,
          data: any,
          scope: any,
          control: any,
        ) {
          if (data.waitBeforeCreate) {
            enteredCreation!();
            await creationGate;
          }
          await control.beforeCreate();
          calls.push({ name, type, scope });
          await control.afterCreate();
          return { passes: 1, failures: 0, synthetic: true };
        },
        async cancelWorkerJobStrict() {
          throw Error("No synthetic live job");
        },
      };
      const service = new PlatformExecutionService(port as any, queue);
      let consumer: Worker | undefined;
      try {
        expect(await (await queue.client).get('eevee:synthetic-fixture')).toBe(fixtureMarker);
        process.env.EEVEE_PLATFORM_GATEWAY_ENABLED = "true";
        process.env.EEVEE_PLATFORM_GATEWAY_PORT = "0";
        process.env.EEVEE_PLATFORM_GATEWAY_HOST = "127.0.0.1";
        const profiles = ["eevee", "espeon"].map((application) => ({
          application,
          realm: application,
          keyEnv: application.toUpperCase() + "_SYNTHETIC_KEY",
          modules: ["batch"],
          operations: ["execute", "read", "cancel"],
          workerTypes: ["node_default"],
        }));
        for (const p of profiles)
          process.env[p.keyEnv] =
            "synthetic-only-key-at-least-32-characters-" + p.application;
        process.env.EEVEE_PLATFORM_APPLICATIONS = JSON.stringify(profiles);
        await service.onModuleInit();
        consumer = new Worker(
          COMMAND_QUEUE,
          (job) => service.dispatch(job.data),
          { connection, prefix, concurrency: 2 },
        );
        const endpoint =
          "http://127.0.0.1:" +
          (service as any).server.address().port +
          "/platform/v1/commands";
        const clients = profiles.map((p) =>
          createClient({
            application: p.application,
            realm: p.realm,
            key: process.env[p.keyEnv]!,
            endpoint,
          }),
        );
        const actor = (application: string, subject = "synthetic-user") => ({
          application,
          realm: application,
          subject,
        });
        const id = randomUUID();
        const input = {
          module: "batch",
          resource: "synthetic-resource",
          executionId: id,
          workerType: "node_default",
          workerData: { files: { "main.js": "// synthetic" } },
        };
        const commands = clients.map((client, i) =>
          client.prepare("execute", actor(profiles[i].application), input),
        );
        await Promise.all(
          clients.map((client, i) => client.submit(commands[i])),
        );
        await expect(clients[0].submit(commands[0])).rejects.toMatchObject({
          status: 409,
        });
        await expect(
          clients[1].read(actor("espeon", "foreign-user"), input),
        ).rejects.toMatchObject({ status: 404 });
        const records: any[] = [];
        for (let i = 0; i < 2; i++) {
          let record: any;
          for (let n = 0; n < 100; n++) {
            record = await clients[i].read(
              actor(profiles[i].application),
              input,
            );
            if (record.status === "completed") break;
            await new Promise((r) => setTimeout(r, 20));
          }
          expect(record.status).toBe("completed");
          expect(record.result.synthetic).toBe(true);
          expect(record.events.map((e: any) => e.name)).toEqual([
            "execution.pending.v1",
            "execution.running.v1",
            "execution.completed.v1",
          ]);
          expect(
            record.events.every(
              (e: any) => e.application === profiles[i].application,
            ),
          ).toBe(true);
          records.push(record);
        }
        expect(calls).toHaveLength(2);
        expect(calls[0].name).not.toBe(calls[1].name);
        expect(calls[0].scope.artifactScope).not.toBe(
          calls[1].scope.artifactScope,
        );
        const state = createRedisExecutionState(await queue.client),
          k = keyFor(records[0]);
        const stale = records[0].events;
        await Promise.all(
          ["a", "b"].map((eventId) =>
            state.transition(k, ["completed"], {
              events: [...stale, { eventId }],
            }),
          ),
        );
        const merged = await state.get(k);
        expect(merged!.events.map((e) => e.eventId)).toEqual(
          expect.arrayContaining(["a", "b"]),
        );
        expect(merged!.events).toHaveLength(5);
        expect(await state.claim("single-reservation", 1000)).toBe(true);
        expect(await state.claim("single-reservation", 1000)).toBe(false);
        const raceInput = {
          ...input,
          executionId: randomUUID(),
          workerData: { waitBeforeCreate: true },
        };
        await clients[1].execute(actor("espeon"), raceInput);
        await creationEntered;
        await expect(
          clients[1].cancel(actor("espeon"), raceInput),
        ).rejects.toMatchObject({ status: 503 });
        expect((await clients[1].read(actor("espeon"), raceInput)).status).toBe(
          "cancelling",
        );
        releaseCreation!();
        let cancelled: any;
        for (let n = 0; n < 100; n++) {
          cancelled = await clients[1].read(actor("espeon"), raceInput);
          if (cancelled.status === "cancelled") break;
          await new Promise((r) => setTimeout(r, 20));
        }
        expect(cancelled.status).toBe("cancelled");
        expect(calls).toHaveLength(2);
      } finally {
        releaseCreation?.();
        if (consumer) await consumer.close();
        await service.onModuleDestroy();
        await queue.close();
        for (const key of Object.keys(process.env))
          if (!(key in old)) delete process.env[key];
        Object.assign(process.env, old);
      }
    });
  },
);
