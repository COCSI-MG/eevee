const { createHash } = require("node:crypto");
const { readdirSync, readFileSync } = require("node:fs");
const { join, relative, resolve } = require("node:path");

/** Project the same service/package layout used by the storage Docker image. */
function storageRuntimeBundle(projectRoot = resolve(__dirname, "../..")) {
  const data = {};
  const items = [];
  function add(source, destination) {
    const key = `runtime-${items.length}`;
    data[key] = readFileSync(source, "utf8");
    items.push({ key, path: destination.replaceAll("\\", "/") });
  }
  function javascriptTree(source, destination) {
    function walk(directory) {
      for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const filename = join(directory, entry.name);
        if (entry.isDirectory()) walk(filename);
        else if (entry.isFile() && entry.name.endsWith(".js"))
          add(filename, join(destination, relative(source, filename)));
      }
    }
    walk(source);
  }
  javascriptTree(join(projectRoot, "file-storage-api/dist"), "");
  const packageRoot = join(projectRoot, "packages/file-storage");
  const packageDestination = "node_modules/@cocsi-mg/eevee-file-storage";
  add(join(packageRoot, "package.json"), `${packageDestination}/package.json`);
  javascriptTree(join(packageRoot, "dist"), `${packageDestination}/dist`);
  if (!items.some((item) => item.path === "server.js") ||
      !items.some((item) => item.path === `${packageDestination}/dist/index.js`))
    throw new Error("Compile a File Storage API e o pacote compartilhado antes de iniciar.");
  return {
    data,
    items,
    checksum: createHash("sha256").update(JSON.stringify([data, items])).digest("hex"),
  };
}

/** Keep the volume projection and rollout hash tied to the complete runtime. */
function storageResources(manifest, bundle, secretVersion) {
  const deployment = manifest.items?.find((item) => item.kind === "Deployment" && item.metadata?.name === "source-storage");
  const code = deployment?.spec?.template?.spec?.volumes?.find((volume) => volume.name === "code");
  if (!code?.configMap) throw new Error("Deployment local do armazenamento inválido.");
  code.configMap.items = bundle.items;
  deployment.spec.template.metadata.annotations = {
    ...deployment.spec.template.metadata.annotations,
    "eevee/storage-config-checksum": createHash("sha256")
      .update(JSON.stringify([bundle.checksum, secretVersion])).digest("hex"),
  };
  return manifest;
}

module.exports = { storageRuntimeBundle, storageResources };
