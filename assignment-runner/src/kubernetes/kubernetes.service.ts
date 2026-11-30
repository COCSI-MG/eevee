import { Injectable, Logger } from "@nestjs/common";
import { ClusterClient as Client1_13, clusterConfig as config } from './cluster-client';
import {
  DEFAULT_NAMESPACE,
  JOB_HOST_ALIASES,
  JOB_IMAGE_PULL_POLICY,
  JOB_IMAGE_PULL_SECRETS,
  JOB_NODE_SELECTOR,
  K8S_JOB_STATUS,
} from "./kubernetes.constants";
import {
  KubernetesJobOptions,
  KubernetesJobResult,
} from "./kubernetes.interfaces";
import { tailLines } from "../common/log-tail.util";
import { eligibleNodeAffinity } from './node-eligibility';

@Injectable()
export class KubernetesService {
  private readonly logger = new Logger(KubernetesService.name);
  private client = new Client1_13({
    config:
      process.env.KUBERNETES_SERVICE_HOST && process.env.KUBERNETES_SERVICE_PORT
        ? config.getInCluster()
        : config.fromKubeconfig(),
    version: "1.13",
  });
  private reportClient: InstanceType<typeof Client1_13> | null = null;

  constructor() {}

  async checkReadiness(): Promise<void> {
    const health = new Client1_13({ config: { timeout: 1500 } });
    await health.api.v1.namespaces(DEFAULT_NAMESPACE).pods.get({
      qs: { limit: 1, labelSelector: 'eevee.health-probe=readiness' },
    });
  }

  private appendConfigMapVolumesAndMounts(
    configMaps: NonNullable<KubernetesJobOptions["configMap"]>,
    volumes: any[],
    volumeMounts: any[],
  ) {
    configMaps.forEach((cm) => {
      volumes.push({
        name: cm.volumeName,
        configMap: {
          name: cm.name,
        },
      });

      volumeMounts.push({
        name: cm.volumeName,
        mountPath: cm.mountPath,
      });
    });
  }

  private appendSharedEmptyDirVolumeAndMounts(
    sharedEmptyDir: NonNullable<KubernetesJobOptions["sharedEmptyDir"]>,
    volumes: any[],
    volumeMounts: any[],
  ) {
    volumes.push({
      name: sharedEmptyDir.volumeName,
      emptyDir: {},
    });

    sharedEmptyDir.mounts.forEach((mount) => {
      volumeMounts.push({
        name: sharedEmptyDir.volumeName,
        mountPath: mount.mountPath,
        ...(mount.subPath ? { subPath: mount.subPath } : {}),
      });
    });
  }

  private appendSecretVolumesAndMounts(
    secretVolumes: NonNullable<KubernetesJobOptions["secretVolumes"]>,
    volumes: any[],
    volumeMounts: any[],
  ) {
    secretVolumes.forEach((sv) => {
      volumes.push({
        name: sv.volumeName,
        secret: { secretName: sv.secretName },
      });
      volumeMounts.push({
        name: sv.volumeName,
        mountPath: sv.mountPath,
        readOnly: true,
      });
    });
  }

  private buildInitContainers(options?: KubernetesJobOptions) {
    return (
      options?.initContainers?.map((container) => ({
        name: container.name,
        image: container.image,
        imagePullPolicy: container.imagePullPolicy || JOB_IMAGE_PULL_POLICY,
        ...(container.restartPolicy
          ? { restartPolicy: container.restartPolicy }
          : {}),
        ...(container.command?.length ? { command: container.command } : {}),
        ...(container.env?.length ? { env: container.env } : {}),
        ...(options?.sharedEmptyDir
          ? {
              volumeMounts: options.sharedEmptyDir.mounts.map((mount) => ({
                name: options.sharedEmptyDir!.volumeName,
                mountPath: mount.mountPath,
                ...(mount.subPath ? { subPath: mount.subPath } : {}),
              })),
            }
          : {}),
      })) || []
    );
  }

  async checkIfJobExists(jobName: string): Promise<boolean> {
    try {
      await this.client.apis.batch.v1
        .namespaces(DEFAULT_NAMESPACE)
        .jobs(jobName)
        .get();
      return true;
    } catch (err) {
      this.logger.debug(
        `Job ${jobName} does not exist: ${err instanceof Error ? err.message : err}`,
      );
      return false;
    }
  }

  async getJob(jobName: string) {
    try {
      // Polled every ~2s while waiting for completion: keep this quiet, do not log the full response.
      return await this.client.apis.batch.v1
        .namespaces(DEFAULT_NAMESPACE)
        .jobs(jobName)
        .get();
    } catch (err) {
      this.logger.error(
        `Error getting job ${jobName}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  async deleteJob(jobName: string): Promise<void> {
    try {
      await this.client.apis.batch.v1
        .namespaces(DEFAULT_NAMESPACE)
        .jobs(jobName)
        .delete({
          qs: {
            propagationPolicy: "Foreground",
          },
        });
      this.logger.debug(`Job ${jobName} deleted`);
    } catch (err) {
      this.logger.error(
        `Error deleting job ${jobName}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  async deletePodsByJobName(jobName: string): Promise<void> {
    try {
      const pods = await this.getJobPods(jobName);

      await Promise.all(
        pods.map((pod) =>
          this.client.api.v1
            .namespaces(DEFAULT_NAMESPACE)
            .pods(pod.metadata.name)
            .delete(),
        ),
      );
    } catch (err) {
      this.logger.error(
        `Error deleting pods for job ${jobName}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  async deleteJobAndPods(jobName: string): Promise<void> {
    await Promise.all([
      this.deleteJob(jobName),
      this.deletePodsByJobName(jobName),
    ]);
  }

  /** Strict platform cancellation. Legacy best-effort cleanup remains unchanged. */
  async deleteJobAndPodsStrict(jobName: string, timeoutMs = 30_000): Promise<void> {
    const unconfirmed = (reason: string) => Object.assign(
      new Error(`Cancellation of ${jobName} is unconfirmed: ${reason}`),
      { code: 'CANCELLATION_UNCONFIRMED' },
    );
    const isNotFound = (error: any) =>
      (error?.statusCode ?? error?.response?.statusCode ?? error?.code) === 404;
    const deadline = Date.now() + timeoutMs;
    const bounded = async <T>(operation: Promise<T>): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([operation, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(unconfirmed('deadline elapsed')), Math.max(0, deadline - Date.now()));
        })]);
      } finally { if (timer) clearTimeout(timer); }
    };
    const endpoint = this.client.apis.batch.v1.namespaces(DEFAULT_NAMESPACE).jobs(jobName);
    let initial: any;
    try { initial = await bounded(endpoint.get()); }
    catch (error) {
      if (isNotFound(error)) throw unconfirmed('Job missing at start; creation may still be in flight');
      throw error;
    }
    const uid = initial?.body?.metadata?.uid;
    if (!uid) throw unconfirmed('initial Job identity missing');
    try {
      await bounded(endpoint.delete({
        qs: { propagationPolicy: 'Foreground' },
        body: { propagationPolicy: 'Foreground', preconditions: { uid } },
      }));
    } catch (error) { if (!isNotFound(error)) throw error; }
    for (;;) {
      let current: any;
      let absent = false;
      try { current = await bounded(endpoint.get()); }
      catch (error) { if (!isNotFound(error)) throw error; absent = true; }
      if (!absent && current?.body?.metadata?.uid !== uid) throw unconfirmed('Job identity changed or response missing');
      const terminalJob = absent || current.body?.status?.conditions?.some(
        (condition: any) => ['Complete', 'Failed'].includes(condition.type) && condition.status === 'True',
      );
      const pods = await bounded(this.getJobPods(jobName));
      if (!Array.isArray(pods)) throw unconfirmed('Pod list missing');
      const terminalPods = pods.every((pod: any) => ['Succeeded', 'Failed'].includes(pod.status?.phase));
      if (terminalJob && terminalPods) return;
      if (Date.now() >= deadline) throw unconfirmed('Job or Pods are still active');
      await bounded(new Promise<void>((resolve) => setTimeout(resolve, Math.min(200, Math.max(0, deadline - Date.now())))));
    }
  }

  async getJobPods(jobName: string) {
    const pods = await this.client.api.v1
      .namespaces(DEFAULT_NAMESPACE)
      .pods.get({
        qs: {
          labelSelector: `job-name=${jobName}`,
        },
      });
    return pods.body.items;
  }

  private unescapeAnsi(text: string): string {
    // This regex matches common ANSI escape codes.
    // It covers sequences like: ESC [ ... m
    // where ESC is \x1B (or \u001b)
    if (!text) return "";

    return text.replace(/\x1b\[.*?m/g, "");
  }

  async getJobLogs(podName: string, containerName?: string): Promise<string> {
    const logs = await this.client.api.v1
      .namespaces(DEFAULT_NAMESPACE)
      .pods(podName)
      .log.get({
        qs: {
          pretty: "true",
          ...(containerName ? { container: containerName } : {}),
        },
      });
    return this.unescapeAnsi(logs.body);
  }

  private async getJobLogsWithRetry(
    podName: string,
    containerName?: string,
  ): Promise<string> {
    const maxRetries = 15;
    const retryDelayMs = 1000;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await this.getJobLogs(podName, containerName);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const isContainerStillInitializing =
          message.includes("PodInitializing") ||
          message.includes("ContainerCreating") ||
          message.includes("waiting to start");

        if (!isContainerStillInitializing || attempt === maxRetries - 1) {
          throw err;
        }

        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }

    throw new Error(`Unable to fetch logs for pod ${podName}`);
  }

  private getLogContainerName(pod: any, jobName: string): string {
    const mainContainer = pod?.status?.containerStatuses?.find(
      (container: any) => container.name === jobName,
    );
    if (mainContainer?.state?.terminated || mainContainer?.state?.running) {
      return jobName;
    }

    const failedInitContainer = [...(pod?.status?.initContainerStatuses ?? [])]
      .reverse()
      .find((container: any) =>
        typeof container.state?.terminated?.exitCode === 'number' &&
        container.state.terminated.exitCode !== 0,
      );

    return failedInitContainer?.name ?? jobName;
  }

  async createJob(
    jobName: string,
    imageName: string,
    command: string[],
    options?: KubernetesJobOptions,
  ) {
    let affinity: ReturnType<typeof eligibleNodeAffinity> | undefined;
    if (process.env.K8S_NODE_DIAGNOSTICS_ENABLED === 'true') {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const maxAge = Number(process.env.K8S_NODE_REPORT_MAX_AGE_SECONDS || 180);
        if (!Number.isFinite(maxAge) || maxAge <= 0 || maxAge > 600) throw new Error('invalid report age budget');
        // Separate short-timeout transport: abort stalled diagnostic reads without
        // changing the timeout policy for worker creation or log collection.
        this.reportClient ??= new Client1_13({
          config: { ...(process.env.KUBERNETES_SERVICE_HOST && process.env.KUBERNETES_SERVICE_PORT
            ? config.getInCluster() : config.fromKubeconfig()), timeout: 1500 },
          version: '1.13',
        });
        const response: any = await Promise.race([
          this.reportClient.api.v1.namespaces(DEFAULT_NAMESPACE)
            .configmaps(process.env.K8S_NODE_REPORT_CONFIGMAP || 'eevee-node-report').get(),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('report read timeout')), 2000); }),
        ]);
        affinity = eligibleNodeAffinity(response.body.data?.['snapshot.json'], DEFAULT_NAMESPACE, JOB_NODE_SELECTOR, maxAge);
        if (!affinity) this.logger.warn('No stable nodes reported; using normal Kubernetes scheduling');
      } catch {
        this.logger.warn('Node diagnostics unavailable; using normal Kubernetes scheduling');
      } finally {
        if (timeout) clearTimeout(timeout);
      }
    }
    const volumes: any[] = [];
    const volumeMounts: any[] = [];

    if (options?.configMap) {
      this.appendConfigMapVolumesAndMounts(
        options.configMap,
        volumes,
        volumeMounts,
      );
    }

    if (options?.sharedEmptyDir) {
      this.appendSharedEmptyDirVolumeAndMounts(
        options.sharedEmptyDir,
        volumes,
        volumeMounts,
      );
    }

    if (options?.secretVolumes?.length) {
      this.appendSecretVolumesAndMounts(
        options.secretVolumes,
        volumes,
        volumeMounts,
      );
    }

    const initContainers = this.buildInitContainers(options);
    if (options?.seedSql) {
      const bootstrap = initContainers.find(
        (container) => container.name === "eevee-worker-bootstrap",
      );
      if (!bootstrap || !options.sharedEmptyDir) {
        throw new Error("SQL seeding requires the bootstrap shared volume");
      }
      volumes.push({
        name: "database-seed",
        configMap: { name: `${jobName}-seed` },
      });
      bootstrap.volumeMounts = [
        ...(bootstrap.volumeMounts || []),
        { name: "database-seed", mountPath: "/eevee-seed" },
      ];
      // Node copies bytes without ever interpreting the SQL as shell source.
      bootstrap.command = [
        "sh",
        "-c",
        'npm start && node -e \'require("fs").copyFileSync(process.argv[1], process.argv[2])\' "$1" "$2"',
        "seed-copy",
        "/eevee-seed/init.sql",
        options.seedSql.targetPath,
      ];
    }
    const podLabels = options?.podLabels || {};

    const jobManifest = {
      apiVersion: "batch/v1",
      kind: "Job",
      metadata: {
        name: jobName,
        ...(Object.keys(podLabels).length ? { labels: podLabels } : {}),
      },
      spec: {
        activeDeadlineSeconds: options?.activeDeadlineSeconds ?? 210,
        ttlSecondsAfterFinished: options?.ttlSecondsAfterFinished ?? 900,
        template: {
          ...(Object.keys(podLabels).length
            ? {
                metadata: {
                  labels: podLabels,
                },
              }
            : {}),
          spec: {
            ...(initContainers.length ? { initContainers } : {}),
            automountServiceAccountToken: false, // security best practice
            ...(affinity ? { affinity } : {}),
            ...(JOB_NODE_SELECTOR ? { nodeSelector: JOB_NODE_SELECTOR } : {}),
            ...(JOB_IMAGE_PULL_SECRETS.length
              ? {
                  imagePullSecrets: JOB_IMAGE_PULL_SECRETS.map((name) => ({
                    name,
                  })),
                }
              : {}),
            ...(JOB_HOST_ALIASES.length
              ? { hostAliases: JOB_HOST_ALIASES }
              : {}),
            containers: [
              {
                name: jobName,
                imagePullPolicy: JOB_IMAGE_PULL_POLICY,
                image: imageName,
                ...(options?.resources ? { resources: options.resources } : {}),
                ...(command.length > 0 && { command: command }),
                ...(options?.mainContainerEnv?.length
                  ? { env: options.mainContainerEnv }
                  : {}),
                volumeMounts: volumeMounts,
              },
            ],
            volumes: volumes,
            restartPolicy: "Never",
          },
        },
        backoffLimit: options?.backoffLimit ?? 0,
      },
    };

    try {
      const response = await this.client.apis.batch.v1
        .namespaces(DEFAULT_NAMESPACE)
        .jobs.post({
          body: jobManifest,
        });
      await options?.afterCreate?.();
      this.logger.debug(`Job ${jobName} created`);
      if (options?.seedSql) {
        try {
          await this.createConfigMap(
            `${jobName}-seed`,
            { "init.sql": options.seedSql.content },
            [
              {
                apiVersion: "batch/v1",
                kind: "Job",
                name: jobName,
                uid: response.body.metadata.uid,
              },
            ],
          );
        } catch (error) {
          await this.deleteJobAndPods(jobName);
          throw error;
        }
      }
      return response;
    } catch (err) {
      this.logger.error(
        `Error creating job ${jobName}: ${err instanceof Error ? err.message : err}`,
      );
      throw err;
    }
  }

  async createAndWaitForJobCompletion(
    jobName: string,
    imageName: string,
    command: string[],
    options?: KubernetesJobOptions,
  ): Promise<KubernetesJobResult> {
    try {
      await this.createJob(jobName, imageName, command, options);

      let i = 0;
      const maxRetries = 100;
      const iterationWaitTime = 2000; // 2 seconds

      let jobStatus;
      do {
        // theres no native function to waiting for a job to complete
        // so we need to check the job status every few seconds
        await new Promise((resolve) => setTimeout(resolve, iterationWaitTime)); // Wait for 5 seconds before checking again
        const response = await this.getJob(jobName);

        if (!response?.body?.status) {
          throw new Error(
            `Job ${jobName} was not found while waiting for completion. It may have been deleted or cancelled.`,
          );
        }

        jobStatus = response.body.status;
      } while (!jobStatus.succeeded && !jobStatus.failed && ++i < maxRetries);

      if (!jobStatus?.succeeded && !jobStatus?.failed) {
        await this.deleteJobAndPods(jobName);
        throw new Error(
          `Job ${jobName} did not finish within ${maxRetries * iterationWaitTime}ms`,
        );
      }

      const status = jobStatus.succeeded
        ? K8S_JOB_STATUS.SUCCEEDED
        : K8S_JOB_STATUS.FAILED;

      // Get the pods created by the job
      const [pod] = await this.getJobPods(jobName);

      if (!pod?.metadata?.name) {
        throw new Error(`No pod found for job ${jobName}.`);
      }
      if (status === K8S_JOB_STATUS.FAILED && pod.status?.initContainerStatuses?.some(
        (container) => container.name === 'eevee-worker-bootstrap' &&
          container.state?.terminated?.exitCode > 0,
      )) {
        throw new Error('Worker bootstrap failed before grading');
      }

      // Get the name of the first pod
      const podName = pod.metadata.name;
      const jobLogs = await this.getJobLogsWithRetry(
        podName,
        this.getLogContainerName(pod, jobName),
      );

      this.logger.debug(
        `Job ${jobName} finished with status ${status}. Log tail:\n${tailLines(jobLogs)}`,
      );

      const result = {
        name: jobName,
        status,
        message: jobLogs,
      };

      return result;
    } catch (err) {
      this.logger.error(
        `Error running job ${jobName}: ${err instanceof Error ? err.message : err}`,
      );
      throw err;
    }
  }

  async createConfigMap(
    name: string,
    data: Record<string, string>,
    ownerReferences?: {
      apiVersion: string;
      kind: string;
      name: string;
      uid: string;
    }[],
  ) {
    const manifest = {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: {
        name: name,
        namespace: DEFAULT_NAMESPACE,
        ...(ownerReferences ? { ownerReferences } : {}),
      },
      data: data,
    };

    try {
      const response = await this.client.api.v1
        .namespaces(DEFAULT_NAMESPACE)
        .configmaps.post({
          body: manifest,
        });
      this.logger.debug(`ConfigMap ${name} created`);
      return response;
    } catch (err) {
      this.logger.error(
        `Error creating ConfigMap ${name}: ${err instanceof Error ? err.message : err}`,
      );
      throw err;
    }
  }

  async deleteConfigMap(name: string) {
    try {
      const response = await this.client.api.v1
        .namespaces(DEFAULT_NAMESPACE)
        .configmaps(name)
        .delete();
      this.logger.debug(`ConfigMap ${name} deleted`);
    } catch (err) {
      this.logger.error(
        `Error deleting ConfigMap ${name}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
