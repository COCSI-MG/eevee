import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {
  integrationRoute,
  integrationLaunchPath,
  integrationHealthPath,
  integrationCredentialEnv,
} = require("../packages/integration-module");

// Existing source IDs and public URLs are preserved. These are host policy,
// never fields that each module author has to repeat.
export function registerIntegration(manifest) {
  const { id, label, description, icon, taskType } = manifest;
  const route = id === "ninetails" ? "/ninetails/" : integrationRoute(id);
  const moduleDefinition = {
    id,
    label,
    description,
    icon,
    taskType,
    route,
    healthPath: integrationHealthPath(route, true, manifest.health),
    status: "active",
    allowedRoles: ["admin", "professor", "aluno"],
  };
  const credentialEnv = integrationCredentialEnv(id);
  const common = {
    id,
    moduleId: id,
    label: `Abrir ${label}`,
    credentialEnv,
    routePrefix: route,
    routeTemplate: integrationLaunchPath(manifest, route),
  };
  if (taskType === "sql") {
    // The current owned-content application uses our reviewed SQL payload.
    // New content formats need a typed public-data adapter, not a user-authored
    // permission or JSON-schema language in the manifest.
    return {
      moduleDefinition,
      credentialEnv,
      provider: {
        id,
        moduleId: id,
        credentialEnv,
        schema: "espeon.sql/v1",
        experience: {
          id,
          label: common.label,
          routePrefix: route,
          routeTemplate: common.routeTemplate,
          capabilities: ["sql.query/v1"],
        },
      },
    };
  }
  const experience = {
    ...common,
    providerIds: [taskType === "project" ? "assignments" : "learning"],
    ...(taskType === "exercise"
      ? {
          authoringProviderIds: ["learning"],
          defaultForProviders: ["learning"],
          allowClosedView: true,
          capabilitiesAny: [["native.practice/v1"], ["native.quiz/v1"]],
        }
      : {
          capabilitiesAny: ["node", "python", "react"].map((runtime) => [
            "eevee.assignment/v1",
            "programming.source/v1",
            `runtime.${runtime}/v1`,
          ]),
        }),
  };
  return { moduleDefinition, credentialEnv, experience };
}
