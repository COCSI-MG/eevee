import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { EXECUTION_REQUEST_QUEUE } from "@eevee/execution-contracts";
import { Queue } from "bullmq";
import { createServer, Server } from "node:http";
import { KubernetesService } from "./kubernetes/kubernetes.service";

@Injectable()
export class RunnerHealthService implements OnModuleInit, OnModuleDestroy {
  private server?: Server;
  private cached?: { until: number; value: Promise<boolean> };
  constructor(
    @InjectQueue(EXECUTION_REQUEST_QUEUE) private readonly queue: Queue,
    private readonly kubernetes: KubernetesService,
  ) {}

  async ready(): Promise<boolean> {
    if (!this.cached || this.cached.until < Date.now()) {
      this.cached = {
        until: Infinity,
        value: (async () => {
          try {
            const client = await this.queue.client;
            if (client.status !== "ready" || !(await client.info()))
              return false;
            await this.kubernetes.checkReadiness();
            return true;
          } catch {
            return false;
          }
        })().finally(() => {
          if (this.cached) this.cached.until = Date.now() + 5000;
        }),
      };
    }
    return this.cached.value;
  }

  async onModuleInit() {
    const port = Number(process.env.RUNNER_HEALTH_PORT ?? 3099);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw Error("Invalid RUNNER_HEALTH_PORT");
    this.server = createServer(async (request, response) => {
      if (request.method !== "GET" || request.url !== "/health") {
        response.writeHead(404);
        response.end();
        return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const ready = await Promise.race([
          this.ready(),
          new Promise<boolean>((resolve) => {
            timer = setTimeout(() => resolve(false), 2000);
          }),
        ]);
        response.writeHead(ready ? 200 : 503, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        response.end(JSON.stringify({ status: ready ? "ok" : "unavailable" }));
      } finally {
        if (timer) clearTimeout(timer);
      }
    });
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject).listen(port, "127.0.0.1", resolve);
    });
  }

  async onModuleDestroy() {
    const server = this.server;
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
}
