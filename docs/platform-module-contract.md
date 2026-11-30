# EEVEE platform module contract

For current module IDs, provider/experience registration and local testing, use [Integration IDs and onboarding](integration-onboarding.md). The shared activity contract supersedes legacy fixed-module adapters. The external `learning-exercises` project now owns the SQL/base/unit/quiz implementation and curriculum, while EEVEE retains canonical assessment records.

The EEVEE shell is the only public entrypoint. A module owns a focused learning
capability, its UI/backend deployment, and its data rules; the platform owns
identity, global navigation, reviewed route registration, visual primitives and
the assignment/class context it explicitly exposes.

## Review-time manifest

The current author format is the seven-field `integration/manifest.json` in
[the integration SDK](../packages/integration-module/README.md). The descriptor
below documents the earlier deployment contract; do not copy it for a new app.

Earlier modules used `module.manifest.json`:

```json
{
  "schemaVersion": 1,
  "id": "lowercase-module-id",
  "routePrefix": "/modules/lowercase-module-id/",
  "healthPath": "/modules/lowercase-module-id/api/healthz",
  "session": {
    "issuer": "eevee-platform",
    "audience": "lowercase-module-id",
    "cookie": "eevee_module_lowercase-module-id",
    "tokenUse": "module-session"
  }
}
```

The manifest is reviewed alongside an EEVEE registry entry, Helm route values,
health probes, tests and a rollback feature flag. It is not a marketplace
descriptor and does not let a browser download or execute arbitrary code.

## Session boundary

The shell's `eevee_auth` cookie stays HttpOnly and is never accepted by a
module. `GET /api/v1/platform/modules/:id/session` validates that EEVEE session,
checks the server-owned module registry and emits a short-lived HttpOnly cookie
at that module's route only. The module verifies a distinct secret, issuer,
audience, module ID and token use. Never share `JWT_SECRET` with modules.

## Integration boundary

A module is an external service boundary, even when its source code happens to
live in the same organization. Module teams receive **no** EEVEE database
credentials, ORM access, network path, schema knowledge as an integration
requirement, or permission to run queries against platform databases.

The platform supplies reviewed, versioned service contracts and narrowly scoped
workload credentials instead. Browser-to-module authentication (the scoped
module cookie above) and module-to-platform authentication are different
credentials with different audiences and lifetimes. A module backend combines
its workload credential with a short-lived user assertion only through an
approved context/authorization contract; it must not infer membership, roles,
class access or ownership from request parameters.

The current published foundations serve different purposes:

- `@cocsi-mg/eevee-platform-auth` shares server-side authentication/policy
  primitives; it does not issue shared accounts, sessions or service
  credentials.
- `@cocsi-mg/eevee-file-storage` is a complete signed-grant contract for the
  File Storage API; callers never see the storage filesystem or its PVC.
- `@cocsi-mg/eevee-platform-runtime` is the signed command contract for
  approved execution workloads.
- `@cocsi-mg/eevee-platform-extensions` is a trusted in-process capability
  registry, not a distributed identity system.

The Integration Module Integration API is the versioned context contract for
learning modules. It provides opaque activity references, catalog/context
responses, and idempotent attempt submission behind module-specific workload
credentials. The Platform API keeps `learning_activity` and related storage
private. See
[guia-migracao-modulos-internos-sql-arquitetura.md](guia-migracao-modulos-internos-sql-arquitetura.md).

## Migration candidates

`sql-practice` and `architecture-forms` remain **planned** compatibility names;
the extracted implementation is registered under `learning-exercises`. Its UI,
PGlite runtime, curriculum and seeder live in that sibling application. EEVEE
retains canonical class/activity records and assessment history through the
generic activity port. Use the current integration manifest and configured
experience, not those old reserved names, when wiring this release.
