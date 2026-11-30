import { createRedisExecutionState } from "./redis-execution-state";
import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { createServer, Server } from "node:http";
import {
  createGateway,
  createDispatcher,
  keyFor,
  COMMAND_QUEUE,
  ApplicationProfile,
  ExecutionState,
  ExecutionRecord,
} from "@cocsi-mg/eevee-platform-runtime";
import { WorkerService } from "../worker/worker.service";
import { WorkerType } from "../worker/enum/worker-type.enum";

/** The app-facing ingress runs in this runner process. Applications never get
 * the private Redis/Kubernetes credentials used by legacy execution queues. */
@Injectable()
export class PlatformExecutionService implements OnModuleInit, OnModuleDestroy {
  private server?: Server;
  private applications: Record<string, ApplicationProfile> = {};
  constructor(
    private readonly workers: WorkerService,
    @InjectQueue(COMMAND_QUEUE) private readonly queue: Queue,
  ) {}

  private async state(): Promise<ExecutionState> {
    return createRedisExecutionState(await this.queue.client);
  }

  private configure() {
    if (process.env.EEVEE_PLATFORM_GATEWAY_ENABLED !== "true") return;
    const entries = JSON.parse(process.env.EEVEE_PLATFORM_APPLICATIONS || "[]");
    if (!Array.isArray(entries) || !entries.length)
      throw new Error(
        "Configure explicit trusted applications before enabling the gateway",
      );
    for (const entry of entries) {
      if (
        !/^[a-z][a-z0-9-]{0,31}$/.test(entry.application) ||
        typeof entry.keyEnv !== "string" ||
        !/^[A-Z][A-Z0-9_]+$/.test(entry.keyEnv)
      )
        throw new Error("Invalid trusted application configuration");
      const key = process.env[entry.keyEnv];
      if (!key || key.length < 32)
        throw new Error("Trusted application key missing");
      if (
        Object.values(this.applications).some((profile) => profile.key === key)
      )
        throw new Error("Applications require distinct signing keys");
      const ids = (value: unknown) =>
        Array.isArray(value) &&
        value.length > 0 &&
        value.every(
          (item) =>
            typeof item === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(item),
        );
      if (
        typeof entry.realm !== "string" ||
        !entry.realm ||
        !ids(entry.modules) ||
        !Array.isArray(entry.operations) ||
        !entry.operations.length ||
        entry.operations.some(
          (op: string) => !["execute", "read", "cancel"].includes(op),
        ) ||
        !Array.isArray(entry.workerTypes) ||
        !entry.workerTypes.length ||
        entry.workerTypes.some(
          (type: WorkerType) => !Object.values(WorkerType).includes(type),
        ) ||
        (entry.maxBytes !== undefined &&
          (!Number.isSafeInteger(entry.maxBytes) ||
            entry.maxBytes <= 0 ||
            entry.maxBytes > 1048576))
      )
        throw new Error("Invalid trusted application policy");
      if (this.applications[entry.application])
        throw new Error("Duplicate application configuration");
      this.applications[entry.application] = {
        realm: entry.realm,
        key,
        modules: entry.modules,
        operations: entry.operations,
        workerTypes: entry.workerTypes,
        maxBytes: entry.maxBytes,
      };
    }
  }
  async handle(envelope: unknown) {
    if (process.env.EEVEE_PLATFORM_GATEWAY_ENABLED !== "true")
      throw Object.assign(new Error("Platform gateway disabled"), {
        status: 503,
      });
    const state = await this.state();
    return createGateway({
      applications: this.applications,
      state,
      queue: {
        add: (message, id) =>
          this.queue.add("execute", message, {
            jobId: id,
            attempts: 1,
            removeOnComplete: false,
            removeOnFail: false,
          }),
        cancel: (name) => this.workers.cancelWorkerJobStrict(name),
      },
    }).handle(envelope);
  }
  async dispatch(envelope: unknown) {
    if (process.env.EEVEE_PLATFORM_GATEWAY_ENABLED !== "true")
      throw new Error("Platform execution disabled");
    const state = await this.state();
    return createDispatcher({
      applications: this.applications,
      state,
      worker: {
        execute: (name, type, data, scope) =>
          this.workers.createWorkerWithInitContainer(
            name,
            type as WorkerType,
            data,
            scope,
            {
              beforeCreate: async () => {
                const record = await state.get(keyFor(scope));
                if (
                  record?.status === "cancelling" ||
                  record?.status === "cancelled"
                )
                  throw Object.assign(
                    new Error("Cancelled before job creation"),
                    { cancelledConfirmed: true },
                  );
                if (record?.status !== "running")
                  throw new Error("Execution is no longer authorized to start");
              },
              afterCreate: async () => {
                const record = await state.get(keyFor(scope));
                if (
                  record?.status === "cancelling" ||
                  record?.status === "cancelled"
                ) {
                  await this.workers.cancelWorkerJobStrict(name);
                  throw Object.assign(
                    new Error("Cancellation confirmed after creation"),
                    { cancelledConfirmed: true },
                  );
                }
              },
            },
          ),
      },
    })(envelope);
  }
  async onModuleInit() {
    this.configure();
    if (process.env.EEVEE_PLATFORM_GATEWAY_ENABLED !== "true") return;
    this.server = createServer(async (req, res) => {
      const json = (status: number, body: unknown) => {
        res.writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify(body));
      };
      if (req.method !== "POST" || req.url !== "/platform/v1/commands") {
        json(404, { error: "Not found" });
        return;
      }
      try {
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 1048576)
            throw Object.assign(new Error("Request too large"), {
              status: 413,
            });
          chunks.push(Buffer.from(chunk));
        }
        const record = await this.handle(
          JSON.parse(Buffer.concat(chunks).toString("utf8")),
        );
        json(200, record);
      } catch (error) {
        const failure = error as Error & {
          status?: number;
          executionId?: string;
        };
        json(failure.status ?? (error instanceof SyntaxError ? 400 : 503), {
          error: failure.status
            ? failure.message
            : "Execution gateway unavailable",
          ...(failure.executionId ? { executionId: failure.executionId } : {}),
        });
      }
    });
    this.server.requestTimeout = 15000;
    this.server.headersTimeout = 10000;
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(
        Number(process.env.EEVEE_PLATFORM_GATEWAY_PORT || 3031),
        process.env.EEVEE_PLATFORM_GATEWAY_HOST || "127.0.0.1",
        resolve,
      );
    });
  }
  async onModuleDestroy() {
    if (this.server)
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
  }
}
