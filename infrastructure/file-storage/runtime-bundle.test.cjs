const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join, resolve } = require("node:path");
const { createRequire } = require("node:module");
const { storageRuntimeBundle, storageResources } = require("./runtime-bundle.cjs");

test("projected local runtime resolves the actual shared package from its own node_modules", () => {
  const directory = mkdtempSync(join(tmpdir(), "eevee-storage-runtime-"));
  try {
    const bundle = storageRuntimeBundle();
    for (const item of bundle.items) {
      const filename = join(directory, item.path);
      assert.ok(resolve(filename).startsWith(resolve(directory) + require("node:path").sep));
      mkdirSync(dirname(filename), { recursive: true });
      writeFileSync(filename, bundle.data[item.key]);
    }
    const requireRuntime = createRequire(join(directory, "server.js"));
    assert.equal(typeof requireRuntime("./server.js").createServer, "function");
    assert.equal(typeof requireRuntime("@cocsi-mg/eevee-file-storage").verifyFileStorageGrant, "function");
    assert.ok(requireRuntime.resolve("@cocsi-mg/eevee-file-storage").startsWith(directory));
    assert.deepEqual(JSON.parse(readFileSync(join(directory, "node_modules/@cocsi-mg/eevee-file-storage/package.json"), "utf8")),
      JSON.parse(readFileSync(join(__dirname, "../../packages/file-storage/package.json"), "utf8")));
  } finally {
    assert.equal(dirname(directory), resolve(tmpdir()));
    assert.ok(directory.includes("eevee-storage-runtime-"));
    rmSync(directory, { recursive: true });
  }
});

test("local Deployment projects the full runtime and rolls when code or signing Secret version changes", () => {
  const bundle = storageRuntimeBundle();
  const manifest = () => ({ apiVersion: "v1", kind: "List", items: [
    { kind: "Service", metadata: { name: "source-storage" } },
    { kind: "Deployment", metadata: { name: "source-storage" }, spec: { template: {
      metadata: { annotations: { unrelated: "preserved" } },
      spec: { volumes: [{ name: "code", configMap: { name: "source-storage" } }, { name: "data", persistentVolumeClaim: { claimName: "eevee-student-source" } }] },
    } } },
  ] });
  const first = storageResources(manifest(), bundle, "1").items[1].spec.template;
  const second = storageResources(manifest(), bundle, "2").items[1].spec.template;
  const third = storageResources(manifest(), { ...bundle, checksum: "changed-shared-code" }, "1").items[1].spec.template;
  assert.deepEqual(first.spec.volumes[0].configMap.items, bundle.items);
  assert.equal(first.metadata.annotations.unrelated, "preserved");
  assert.equal(first.spec.volumes[1].persistentVolumeClaim.claimName, "eevee-student-source");
  assert.notEqual(first.metadata.annotations["eevee/storage-config-checksum"], second.metadata.annotations["eevee/storage-config-checksum"]);
  assert.notEqual(first.metadata.annotations["eevee/storage-config-checksum"], third.metadata.annotations["eevee/storage-config-checksum"]);
});
