import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EXECUTION_REQUEST_QUEUE } from '@eevee/execution-contracts';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { UserRole } from 'src/user/user-role';
import {
  findEnabledPlatformModule,
  platformModuleDefinitions,
} from './module-registry';
import { ModuleSessionService } from './module-session.service';

type State = 'ready' | 'unavailable' | 'not-configured';
export interface ServiceHealth {
  id: string;
  label: string;
  state: State;
}

@Injectable()
export class PlatformHealthService {
  private cached?: { until: number; value: Promise<ServiceHealth[]> };
  private pending = new Map<string, Promise<unknown>>();
  private moduleChecks = new Map<
    string,
    { until: number; value: Promise<ServiceHealth> }
  >();

  constructor(
    private readonly config: ConfigService,
    private readonly database: DataSource,
    @InjectQueue(EXECUTION_REQUEST_QUEUE) private readonly queue: Queue,
    private readonly sessions: ModuleSessionService,
  ) {}

  private async probe(
    id: string,
    label: string,
    action: () => Promise<unknown>,
  ): Promise<ServiceHealth> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // At most one outstanding operation per dependency, including a stalled
      // database/Redis request. Never accumulate probes behind an outage.
      let operation = this.pending.get(id);
      if (!operation) {
        operation = Promise.resolve()
          .then(action)
          .finally(() => this.pending.delete(id));
        this.pending.set(id, operation);
      }
      await Promise.race([
        operation,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Health deadline')), 2000);
        }),
      ]);
      return { id, label, state: 'ready' };
    } catch {
      // Infrastructure errors can contain credentials, SQL or private hosts.
      return { id, label, state: 'unavailable' };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private http(id: string, label: string, raw?: string) {
    if (!raw)
      return Promise.resolve<ServiceHealth>({
        id,
        label,
        state: 'not-configured',
      });
    return this.probe(id, label, async () => {
      // Targets come only from trusted server configuration, never a request.
      const url = new URL(raw);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw new Error('Invalid health endpoint');
      const result = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(1500),
      });
      if (!result.ok || (await result.json()).status !== 'ok')
        throw new Error('Unavailable');
    });
  }

  private dependencies(): Promise<ServiceHealth[]> {
    if (!this.cached || this.cached.until < Date.now()) {
      const storage = this.config
        .get<string>('EEVEE_STORAGE_URL')
        ?.replace(/\/$/, '');
      this.cached = {
        until: Date.now() + 5000,
        value: Promise.all([
          Promise.resolve<ServiceHealth>({
            id: 'api',
            label: 'API EEVEE',
            state: 'ready',
          }),
          this.probe('database', 'Banco de dados', async () => {
            if (!this.database.isInitialized) throw new Error('Unavailable');
            await this.database.query('SELECT 1');
          }),
          this.probe('redis', 'Fila de execução', async () => {
            const client = await this.queue.client;
            if (client.status !== 'ready' || !(await client.info()))
              throw new Error('Unavailable');
          }),
          this.http(
            'storage',
            'Armazenamento',
            storage ? `${storage}/health` : undefined,
          ),
          this.http(
            'runner',
            'Executor de atividades',
            this.config.get<string>('RUNNER_HEALTH_URL') ??
              (this.config.get('ENV') === 'local'
                ? 'http://127.0.0.1:3099/health'
                : undefined),
          ),
        ]),
      };
    }
    return this.cached.value;
  }

  async status(role: UserRole) {
    const services = this.dependencies();
    const definitions = this.config.get<string>(
      'PLATFORM_MODULE_DEFINITIONS_JSON',
    );
    const enabled = this.config.get<string>('PLATFORM_MODULES_ENABLED');
    const healthUrls: Record<string, string> = JSON.parse(
      this.config.get<string>('PLATFORM_MODULE_HEALTH_URLS_JSON') || '{}',
    );
    const registrations = [
      ...JSON.parse(this.config.get<string>('ACTIVITY_PROVIDERS_JSON') || '[]'),
      ...JSON.parse(
        this.config.get<string>('ACTIVITY_EXPERIENCES_JSON') || '[]',
      ),
    ];
    const modules = await Promise.all(
      platformModuleDefinitions(definitions)
        .filter(
          (module) =>
            module.status === 'active' && module.allowedRoles.includes(role),
        )
        .map(async ({ allowedRoles: _roles, healthEndpoint, ...module }) => {
          const credentials = registrations.filter(
            (item) => item.moduleId === module.id,
          );
          const configured =
            module.id === 'ninetails' ||
            (this.sessions.isConfigured(module.id) &&
              credentials.every(
                (item) =>
                  (this.config.get<string>(item.credentialEnv)?.length ?? 0) >=
                  32,
              ) &&
              (module.id !== 'espeon' || credentials.length > 0));
          const isEnabled = Boolean(
            findEnabledPlatformModule(module.id, enabled, definitions),
          );
          let state: State = 'not-configured';
          if (isEnabled && configured) {
            // Optional services are checked directly by the API. Never route
            // health polling through the frontend or gate core availability.
            // The registration already includes the manifest-derived target.
            // Retain the old map only as a compatible operator override.
            const target = healthUrls[module.id] ?? healthEndpoint;
            const key = `${module.id}:${target}`;
            let cached = this.moduleChecks.get(key);
            if (!cached || cached.until < Date.now()) {
              cached = {
                until: Date.now() + 5000,
                value: this.http(`module:${module.id}`, module.label, target),
              };
              this.moduleChecks.set(key, cached);
            }
            state = (await cached.value).state;
          }
          return {
            ...module,
            enabled: isEnabled,
            configured,
            state,
          };
        }),
    );
    return {
      checkedAt: new Date().toISOString(),
      services: await services,
      modules,
    };
  }
}
