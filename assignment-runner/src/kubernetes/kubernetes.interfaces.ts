export interface KubernetesJobResult {
  name: string;
  status: string;
  message: string;
}

export interface KubernetesJobConfigMap {
  name: string;
  volumeName: string;
  mountPath: string;
}

export interface KubernetesJobInitContainer {
  name: string;
  image: string;
  imagePullPolicy?: 'Never' | 'IfNotPresent' | 'Always';
  restartPolicy?: 'Always';
  command?: string[];
  env?: {
    name: string;
    value: string;
  }[];
}

export interface KubernetesJobSharedEmptyDir {
  volumeName: string;
  mounts: {
    mountPath: string;
    subPath?: string;
  }[];
}

export interface KubernetesJobSecretVolume {
  secretName: string;
  volumeName: string;
  mountPath: string;
}

export interface KubernetesJobEnvVar {
  name: string;
  value: string;
}

export interface KubernetesJobOptions {
  /** Trusted in-process control; never populated from worker payloads or serialized into the Job. */
  afterCreate?: () => Promise<void>;
  seedSql?: { content: string; targetPath: string };
  configMap?: KubernetesJobConfigMap[];
  initContainers?: KubernetesJobInitContainer[];
  sharedEmptyDir?: KubernetesJobSharedEmptyDir;
  secretVolumes?: KubernetesJobSecretVolume[];
  podLabels?: Record<string, string>;
  mainContainerEnv?: KubernetesJobEnvVar[];
  command?: string[];
  backoffLimit?: number;
  activeDeadlineSeconds?: number;
  ttlSecondsAfterFinished?: number;
  resources?: {
    requests: { cpu: string; memory: string };
    limits: { cpu: string; memory: string };
  };
}
