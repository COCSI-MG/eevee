# Manifest-derived health registration

The shared SDK exports integrationHealthPath(IntegrationManifestV1). It derives
the backend probe path from the existing moduleDefinition.healthPath and
routing.preservePrefix fields. No additional portable manifest keys were added.
Local registration combines that path with the existing routing.backendPort;
deployment registration uses catalog backendOrigins.release. The resolved
server-only healthEndpoint travels with the generated module definition and
is omitted from public inventory/status responses. The old standalone health
map remains a compatible operator override and is no longer generated/required.

All checks passed on Node 22.12: the SDK's 31 tests, 15 API registry/session/
health tests, 8 routing/registration tests, and the API TypeScript check.
Helm lint/template passed with namespace-expanded health endpoints. Existing
host keys were reused and generated local/release registration was refreshed.
Module enablement remains false by default; no external applications started.

Direct local probes at validation time found no responding backend at Ninetails
3100, ESPEON 3200 or exercises 3202. Refreshing registration/restarting the API
loads the targets; availability then depends on independently starting the
selected external applications. Core availability remains independent.

Git whitespace checks passed, HEAD was unchanged and no changes were staged.
No commits, pushes, package publishing or deployment.
