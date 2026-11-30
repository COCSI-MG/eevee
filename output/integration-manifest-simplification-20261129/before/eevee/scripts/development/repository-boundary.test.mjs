import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  cpSync,
  rmSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { loadIntegrations } from "../../integrations/load.mjs";
import { writeLocalConfiguration } from "./configure-host.mjs";
import { parseEnv } from "node:util";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

test("EEVEE registrations stay inside its repository", () => {
  for (const entry of loadIntegrations().entries)
    assert.ok(entry.filename.startsWith(root + path.sep));
});

test("health is derived from each registered manifest without a separate URL map", () => {
  const definitions = loadIntegrations("local").moduleDefinitions;
  assert.equal(
    definitions.find((module) => module.id === "ninetails").healthEndpoint,
    "http://127.0.0.1:3100/ninetails/api/healthz",
  );
  assert.equal(
    definitions.find((module) => module.id === "espeon").healthEndpoint,
    "http://127.0.0.1:3200/healthz",
  );
  assert.equal(
    definitions.find((module) => module.id === "learning-exercises")
      .healthEndpoint,
    "http://127.0.0.1:3202/modules/learning-exercises/api/healthz",
  );
  assert.ok(
    loadIntegrations("release")
      .moduleDefinitions.find((module) => module.id === "espeon")
      .healthEndpoint.includes("{{ .Release.Namespace }}"),
  );
});

test("separate registration configuration retains private keys and creates no external app profiles", () => {
  const temporary = mkdtempSync(
    path.join(tmpdir(), "eevee-registration-config-"),
  );
  try {
    const state = path.join(temporary, ".state");
    const apiFile = path.join(temporary, ".env.integrations");
    writeLocalConfiguration(state, apiFile);
    const env = parseEnv(readFileSync(apiFile, "utf8"));
    const keys = readFileSync(
      path.join(state, "integration-keys.json"),
      "utf8",
    );
    assert.equal(env.PLATFORM_MODULES_ENABLED, "");
    assert.equal(
      JSON.parse(env.PLATFORM_MODULE_DEFINITIONS_JSON).find(
        (module) => module.id === "espeon",
      ).healthEndpoint,
      "http://127.0.0.1:3200/healthz",
    );
    assert.equal(env.PLATFORM_MODULE_HEALTH_URLS_JSON, undefined);
    assert.equal(
      JSON.parse(env.PLATFORM_MODULE_DEFINITIONS_JSON).find(
        (module) => module.id === "espeon",
      ).label,
      "ESPEON",
    );
    assert.equal(
      env.PLATFORM_MODULE_SESSION_SECRET_ESPEON,
      JSON.parse(keys).modules.espeon.sessionSecret,
    );
    writeLocalConfiguration(state, apiFile);
    assert.equal(
      readFileSync(path.join(state, "integration-keys.json"), "utf8"),
      keys,
    );
    for (const name of [
      "api",
      "runner",
      "front",
      "espeon",
      "ninetails",
      "exercises",
    ])
      assert.equal(existsSync(path.join(state, `${name}.env`)), false);
  } finally {
    assert.equal(path.dirname(temporary), path.resolve(tmpdir()));
    assert.ok(
      path.basename(temporary).startsWith("eevee-registration-config-"),
    );
    rmSync(temporary, { recursive: true });
  }
});

test("registration inspection works in an isolated EEVEE directory with no sibling projects", () => {
  const temporary = mkdtempSync(
    path.join(tmpdir(), "eevee-isolated-registration-"),
  );
  try {
    cpSync(
      path.join(root, "integrations"),
      path.join(temporary, "integrations"),
      { recursive: true },
    );
    const destination = path.join(
      temporary,
      "packages/learning-module-contracts",
    );
    mkdirSync(destination, { recursive: true });
    for (const filename of ["package.json", "integration-manifest.schema.json"])
      copyFileSync(
        path.join(root, "packages/learning-module-contracts", filename),
        path.join(destination, filename),
      );
    cpSync(
      path.join(root, "packages/learning-module-contracts/dist"),
      path.join(destination, "dist"),
      { recursive: true },
    );
    const result = spawnSync(
      process.execPath,
      [path.join(temporary, "integrations/sync.mjs")],
      { cwd: temporary, encoding: "utf8", windowsHide: true, timeout: 5000 },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /ninetails/);
    assert.match(result.stdout, /espeon/);
    assert.match(result.stdout, /external module repository/);
  } finally {
    assert.equal(path.dirname(temporary), path.resolve(tmpdir()));
    assert.ok(
      path.basename(temporary).startsWith("eevee-isolated-registration-"),
    );
    rmSync(temporary, { recursive: true });
  }
});
