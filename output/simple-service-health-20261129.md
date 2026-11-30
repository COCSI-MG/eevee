# Direct startup and API service health — 29 November 2026

Startup targets directly run npm in platform-api, assignment-runner and front.
Removed the development supervisor, launch wrapper, startup port checks,
standalone gateway, local diagnostics service and CLI status script.

The authenticated Platform API GET /v1/platform/modules/status checks core
dependencies and enabled modules' registered health endpoints. The modules
page polls that endpoint every 15 seconds and displays its results. Next's
normal development rewrites provide module routing on frontend port 3000.
External applications remain configured and started in their own repositories.

Validation passed: 10 API/registry tests, 3 runner readiness tests, 8 UI/icon
tests, and 18 registration/routing/Ninetails HTTP/security tests (39 total).
Routing tests exercise installed Next HTTP and WebSocket proxy behavior,
cookie forwarding and forwarded Host handling. Ninetails still enforces
authentication, mutation origins and staff-only evidence access.

API and runner builds passed. Frontend and Ninetails TypeScript checks passed.
Make dry runs confirmed the three direct npm commands. Git whitespace checks
passed; no staged files or HEAD changes. Private generated registration is
ignored by Git and Docker. Existing integration keys were reused.

This is source validation, not an interactive end-to-end release run. Images
were not rebuilt for this simplification. No commits, pushes or deployment.
