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
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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

test("health resolves from each registered manifest without a separate URL map", () => {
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
    assert.equal(env.PLATFORM_MODULES_ENABLED, loadIntegrations("local").enabled.join(","));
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
    const destination = path.join(temporary, "packages/integration-module");
    mkdirSync(destination, { recursive: true });
    for (const filename of ["package.json", "integration-manifest.schema.json"])
      copyFileSync(
        path.join(root, "packages/integration-module", filename),
        path.join(destination, filename),
      );
    cpSync(
      path.join(root, "packages/integration-module/dist"),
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
    assert.match(result.stdout, /task: project/);
    assert.match(result.stdout, /health: http:\/\/127\.0\.0\.1:3200\/healthz/);
    // Explicit health paths reach the backend; missing health keeps the default.
    for (const id of ["ninetails", "espeon", "learning-exercises"]) {
      const file = path.join(temporary, "integrations/manifests", `${id}.json`);
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      if (id === "learning-exercises") delete manifest.health;
      else manifest.health = "api/ready";
      writeFileSync(file, JSON.stringify(manifest));
    }
    const loader = pathToFileURL(
      path.join(temporary, "integrations/load.mjs"),
    ).href;
    const explicit = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const {loadIntegrations}=await import(${JSON.stringify(loader)}); console.log(JSON.stringify(loadIntegrations().moduleDefinitions.map(m=>[m.id,m.healthPath,m.healthEndpoint])));`,
      ],
      { cwd: temporary, encoding: "utf8", windowsHide: true, timeout: 5000 },
    );
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.deepEqual(JSON.parse(explicit.stdout), [
      [
        "ninetails",
        "/ninetails/api/ready",
        "http://127.0.0.1:3100/ninetails/api/ready",
      ],
      ["espeon", "/modules/espeon/api/ready", "http://127.0.0.1:3200/ready"],
      [
        "learning-exercises",
        "/modules/learning-exercises/api/healthz",
        "http://127.0.0.1:3202/modules/learning-exercises/api/healthz",
      ],
    ]);
    // Disabled modules cannot make core development startup depend on their files.
    const missing = path.resolve(
      temporary,
      "integrations/manifests/espeon.json",
    );
    assert.ok(missing.startsWith(temporary + path.sep));
    const catalogFile = path.join(temporary, "integrations/catalog.json");
    const catalog = JSON.parse(readFileSync(catalogFile, "utf8"));
    for (const entry of catalog.integrations) entry.enabled = false;
    writeFileSync(catalogFile, JSON.stringify(catalog));
    unlinkSync(missing);
    const optional = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const {loadIntegrations}=await import(${JSON.stringify(loader)}); console.log(loadIntegrations('local',{enabledOnly:true}).entries.length);`,
      ],
      { cwd: temporary, encoding: "utf8", windowsHide: true, timeout: 5000 },
    );
    assert.equal(optional.status, 0, optional.stderr);
    assert.equal(optional.stdout.trim(), "0");
  } finally {
    assert.equal(path.dirname(temporary), path.resolve(tmpdir()));
    assert.ok(
      path.basename(temporary).startsWith("eevee-isolated-registration-"),
    );
    rmSync(temporary, { recursive: true });
  }
});
