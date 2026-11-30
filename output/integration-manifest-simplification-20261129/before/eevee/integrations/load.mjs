import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, "..");
const require = createRequire(import.meta.url);
const {
  parseIntegrationManifest,
  integrationHealthPath,
} = require("../packages/learning-module-contracts");
export function loadIntegrations(environment = "local") {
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
    throw Error("Invalid integration catalog");
  const seen = new Set();
  const entries = catalog.integrations.map((entry) => {
    if (
      typeof entry.manifest !== "string" ||
      typeof entry.enabled !== "boolean"
    )
      throw Error("Invalid integration registration");
    const filename = path.resolve(directory, entry.manifest);
    if (!filename.startsWith(root + path.sep))
      throw Error("Registration must be inside the EEVEE repository");
    const manifest = parseIntegrationManifest(
      JSON.parse(readFileSync(filename, "utf8")),
    );
    if (seen.has(manifest.moduleDefinition.id))
      throw Error("Duplicate integration module");
    seen.add(manifest.moduleDefinition.id);
    const packages = Object.entries(manifest.packageDefinitions).map(
      ([role, definition]) => ({ role, definition }),
    );
    const endpoint = entry.providerEndpoints?.[environment];
    if (manifest.provider && (typeof endpoint !== "string" || !endpoint))
      throw Error("Provider endpoint binding required");
    const backendOrigin =
      entry.backendOrigins?.[environment] ??
      (environment === "local"
        ? `http://127.0.0.1:${manifest.routing.backendPort}`
        : undefined);
    if (backendOrigin !== undefined) {
      if (typeof backendOrigin !== "string")
        throw Error("Invalid backend origin binding");
      // Namespace templates are expanded by Helm; they remain host-owned metadata.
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
        throw Error("Backend binding must be an HTTP(S) origin");
    }
    const healthEndpoint = backendOrigin
      ? backendOrigin.replace(/\/$/, "") + integrationHealthPath(manifest)
      : undefined;
    return { ...entry, manifest, filename, packages, endpoint, healthEndpoint };
  });
  return {
    entries,
    enabled: entries
      .filter((entry) => entry.enabled)
      .map((entry) => entry.manifest.moduleDefinition.id),
    moduleDefinitions: entries.map((entry) => ({
      ...entry.manifest.moduleDefinition,
      ...(entry.healthEndpoint ? { healthEndpoint: entry.healthEndpoint } : {}),
    })),
    activityProviders: entries
      .filter((entry) => entry.manifest.provider)
      .map((entry) => ({
        ...entry.manifest.provider,
        moduleId: entry.manifest.moduleDefinition.id,
        endpoint: entry.endpoint,
      })),
    activityExperiences: entries
      .filter((entry) => entry.manifest.experience)
      .map((entry) => entry.manifest.experience),
  };
}
