# Optional modules and independent runtimes

EEVEE's local Node baseline is restored to 22; Ninetails retains its own Node
24 runtime. External applications are separate processes reached through HTTP.
Shared libraries installed in EEVEE remain compatible with Node 22. There is
no shared process, dependency installation or runtime-version requirement.

The runner's Kubernetes client now uses a locked, scoped Undici 7.30.2 override,
which loads on the existing Node 22.12 runtime. No Node installation or global
version switch was performed.

Marketplace modules are disabled by default in the catalog. Direct backend
health URLs are supplied through PLATFORM_MODULE_HEALTH_URLS_JSON. Disabled
modules are not probed, missing targets are not guessed, and stopped modules
are reported as unavailable without affecting core service health. Probes no
longer pass through Next rewrites or create frontend proxy error polling.
Explicit API .env settings take precedence over generated registration.

Validation passed:

- Node 22.12: 47 API/activity/health tests, full runner suite (63 passed, one
  opt-in test skipped), 8 frontend/icon tests and 7 routing/registration tests.
- API, runner and frontend TypeScript checks on Node 22.12.
- Node 24: all 110 Ninetails tests, including internal direct health probes,
  cookie/Host/origin protection and staff-only detection evidence.
- An actual Node 22.12 health-service HTTP call to the Ninetails HTTP handler
  running on Node 24.22.3. The probe returned ready; after the owned fixture
  stopped, it returned unavailable while core health remained ready. See
  mixed-runtime-optional-health-20261129.json. This fixture used synthetic core
  dependencies, not the user's database, accounts or running application.
- Helm lint/template with generated values; direct npm Make dry runs; Git
  whitespace checks, unchanged HEAD and no staged changes.

Restart the user's API/frontend to reload environment and rewrite configuration.
Existing user services were not stopped. No commits, pushes, publishing or
deployment. Earlier notes describing one Node 24 runtime for the whole local
stack or health probes through FRONT_URL are superseded by this correction.
