# EEVEE File Storage

`@cocsi-mg/eevee-file-storage` is the shared protocol library for EEVEE file
storage consumers. It defines and signs the short-lived, scoped capabilities
accepted by the File Storage API.

The package deliberately does not expose the service's filesystem store. That
implementation remains private to the single-writer File Storage API process;
sharing it would couple callers to its PVC and durability model. Platform API
and Assignment Runner use this package to issue grants, while the storage API
uses it to verify them.

```ts
import { issueFileStorageGrant } from '@cocsi-mg/eevee-file-storage';

const token = issueFileStorageGrant({
  secret: process.env.EEVEE_STORAGE_SIGNING_SECRET!,
  scope: 'eevee-u42-a10',
  permissions: ['read'],
});
```

Grants are audience-bound, valid for at most five minutes, and can optionally
be bound to one immutable snapshot. Never send the signing secret to a browser.
