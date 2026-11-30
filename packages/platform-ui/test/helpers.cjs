// Every test exercises the BUILT package in dist/ (run `npm run build` first),
// so what is verified is exactly what gets packed and published.
const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const esbuild = require('esbuild');
const repo = path.resolve(__dirname, '../../..');
const packageRoot = path.resolve(__dirname, '..');
const distDirectory = path.join(packageRoot, 'dist');
const entry = path.join(distDirectory, 'index.js');
const stylesPath = path.join(distDirectory, 'styles.css');
if (!fs.existsSync(entry) || !fs.existsSync(stylesPath))
  throw new Error(
    'Missing build output in ' + distDirectory + '; run `npm run build` first.',
  );
const consumerRuntimes = [
  { name: 'ESPEON React 18', root: path.resolve(repo, '../ESPEON/frontend') },
  { name: 'EEVEE React 19', root: path.join(repo, 'front') },
].filter((runtime) =>
  fs.existsSync(path.join(runtime.root, 'node_modules', 'react')),
);
// Standalone checkouts (e.g. CI publish) fall back to this package's own React.
const runtimes = (
  consumerRuntimes.length > 0
    ? consumerRuntimes
    : [{ name: 'Package React', root: packageRoot }]
).map((runtime) => ({
  ...runtime,
  require: createRequire(path.join(runtime.root, 'package.json')),
}));
function loadUI(runtime) {
  const code = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['react', 'react/*'],
    logLevel: 'silent',
  }).outputFiles[0].text;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(
    runtime.require,
    module,
    module.exports,
  );
  return module.exports;
}
// Resolved through the design-tokens package `exports` map (built dist).
const tokensCssPath =
  require.resolve('@cocsi-mg/eevee-design-tokens/tokens.css');
const css =
  fs.readFileSync(tokensCssPath, 'utf8') +
  '\n' +
  fs.readFileSync(stylesPath, 'utf8');
module.exports = {
  repo,
  packageRoot,
  distDirectory,
  entry,
  stylesPath,
  tokensCssPath,
  runtimes,
  loadUI,
  css,
};
