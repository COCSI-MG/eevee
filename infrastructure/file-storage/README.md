# Student source storage

The [File Storage API](../../file-storage-api/README.md) contains the HTTP
server, storage engine, backup CLI, tests, and Dockerfile. This directory
contains the [local launcher](./start-local.cjs), the
[Minikube Deployment and Service](./minikube.yaml), and the
[local claim manifest](./minikube-pvc.yaml).

`make up` starts infrastructure and runs the storage launcher in the foreground,
keeping its local port-forward open. With Minikube already running, use
`make up-file-storage-api` for storage alone; `make up-infra` starts infrastructure
without storage. The launcher provisions missing resources and waits for the service.
The Deployment projects compiled service JavaScript and the complete shared
storage package (`package.json` and `dist`) from a ConfigMap, preserving its
`node_modules/@cocsi-mg/eevee-file-storage` layout. Code/Secret changes trigger a
rollout. It stores data under
`/data/source` on the `eevee-student-source` claim. See the
[local development guide](../../docs/local-development.md#iniciar-a-file-storage-api).

The [production rollout guide](../../docs/file-storage-rollout/SOURCE-STORAGE.md)
covers how Helm provisions the [claim](../helm/eevee/templates/source-storage-pvc.yaml)
and mounts it in the [storage Deployment](../helm/eevee/templates/source-storage.yaml).

For manual export to your workstation and recovery, follow the
[backup and restore runbook](./BACKUP.md).
