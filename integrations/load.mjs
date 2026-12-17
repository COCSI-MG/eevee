import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerIntegration } from "./registration.mjs";
const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, "..");
const require = createRequire(import.meta.url);
const {
  parseIntegrationManifest,
  integrationHealthPath,
} = require("../packages/integration-module");

export function loadIntegrations(
  environment = "local",
  { enabledOnly = false } = {},
) {
  if (!["local", "release"].includes(environment))
    throw Error("Unknown integration environment");
  const catalog = JSON.parse(
    readFileSync(path.join(directory, "catalog.json"), "utf8"),
  );
  if (
    catalog.schemaVersion !== 1 ||
    !Array.isArray(catalog.integrations) ||
    catalog.integrations.length > 16
  )
    throw Error("Invalid host integration catalog");
  const seen = new Set();
  const selected = enabledOnly
    ? catalog.integrations.filter((entry) => entry?.enabled === true)
    : catalog.integrations;
  const entries = selected.map((entry) => {
    if (
      !entry ||
      typeof entry.manifest !== "string" ||
      typeof entry.enabled !== "boolean"
    )
      throw Error("Registration needs a manifest path and enabled flag");
    const filename = path.resolve(directory, entry.manifest);
    if (!filename.startsWith(root + path.sep))
      throw Error("Registration must be inside the EEVEE repository");
    let manifest;
    try {
      manifest = parseIntegrationManifest(
        JSON.parse(readFileSync(filename, "utf8")),
      );
    } catch (error) {
      throw Error(`${entry.manifest}: ${error.message}`);
    }
    if (seen.has(manifest.id))
      throw Error(`Duplicate integration ID: ${manifest.id}`);
    seen.add(manifest.id);
    const registration = registerIntegration(manifest);
    const local = entry.local;
    const routing = local && {
      frontendPort: local.frontendPort ?? local.port ?? local.backendPort,
      backendPort: local.backendPort ?? local.port,
      preservePrefix: local.preservePrefix ?? true,
      ...(local.websocketPort === undefined
        ? {}
        : { websocketPort: local.websocketPort }),
    };
    if (
      !routing ||
      typeof routing.preservePrefix !== "boolean" ||
      [
        "frontendPort",
        "backendPort",
        ...(routing.websocketPort === undefined ? [] : ["websocketPort"]),
      ].some(
        (key) =>
          !Number.isInteger(routing[key]) ||
          routing[key] < 1 ||
          routing[key] > 65535,
      )
    )
      throw Error(
        `${manifest.id}: configure local.port (or frontendPort/backendPort for a split app) in the host catalog`,
      );
    const backendOrigin =
      entry.backendOrigins?.[environment] ??
      (environment === "local"
        ? `http://127.0.0.1:${routing.backendPort}`
        : undefined);
    if (backendOrigin !== undefined) {
      const url = new URL(
        backendOrigin.replace(/\{\{\s*\.Release\.Namespace\s*\}\}/g, "eevee"),
      );
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== "/"
      )
        throw Error(
          `${manifest.id}: backend binding must be an HTTP(S) origin`,
        );
    }
    const origin = backendOrigin?.replace(/\/$/, "");
    const healthEndpoint = origin
      ? origin +
        integrationHealthPath(
          registration.moduleDefinition.route,
          routing.preservePrefix,
          manifest.health,
        )
      : undefined;
    if (registration.provider) {
      if (!origin)
        throw Error(`${manifest.id}: configure its deployment backend origin`);
      registration.provider.endpoint = `${origin}/activity-provider/v1`;
    }
    return {
      ...entry,
      ...registration,
      manifest,
      filename,
      routing,
      healthEndpoint,
    };
  });
  return {
    entries,
    enabled: entries
      .filter((entry) => entry.enabled)
      .map((entry) => entry.manifest.id),
    moduleDefinitions: entries.map((entry) => ({
      ...entry.moduleDefinition,
      ...(entry.healthEndpoint ? { healthEndpoint: entry.healthEndpoint } : {}),
    })),
    activityProviders: entries
      .filter((entry) => entry.provider)
      .map((entry) => entry.provider),
    activityExperiences: entries
      .filter((entry) => entry.experience)
      .map((entry) => entry.experience),
  };
}
