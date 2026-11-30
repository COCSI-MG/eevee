import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, realpathSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync, cpSync, rmSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const foundation = ['design-tokens', 'execution-contracts', 'file-storage', 'integration-module', 'platform-auth', 'platform-extensions', 'platform-runtime', 'platform-ui'];
const optional = process.argv.includes('--include-learning-workspace') ? ['learning-workspace'] : [];
if (process.argv.slice(2).some(value => value !== '--include-learning-workspace')) throw new Error('Only --include-learning-workspace is supported.');
if (Number(process.versions.node.split('.')[0]) !== 24) throw new Error('Run this validator with Node 24 explicitly.');
const npmCli = process.env.npm_execpath;
if (!npmCli || !path.isAbsolute(npmCli) || !existsSync(npmCli) || !/^npm-cli\.(?:c?js)$/i.test(path.basename(npmCli))) {
  throw new Error('Set npm_execpath to the absolute installed npm-cli.js path; the validator never invokes a global npm.cmd.');
}
const npmRequire = createRequire(npmCli);
const tar = npmRequire('tar');
if (typeof tar.x !== 'function') throw new Error('The supplied npm installation must include its tar extraction dependency.');
const stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}`;
const output = path.join(repository, 'output', 'platform-packages', stamp);
const temporary = mkdtempSync(path.join(os.tmpdir(), 'eevee-platform-packages-'));
const consumer = path.join(temporary, 'consumer');
mkdirSync(output, { recursive: true }); mkdirSync(consumer, { recursive: true });
const userConfig = path.join(temporary, 'user.npmrc'), globalConfig = path.join(temporary, 'global.npmrc');
writeFileSync(userConfig, ''); writeFileSync(globalConfig, '');
const environment = {};
for (const name of ['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PATH', 'Path']) if (process.env[name] !== undefined) environment[name] = process.env[name];
environment.PATH = `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
delete environment.Path;
Object.assign(environment, { npm_execpath: npmCli, npm_node_execpath: process.execPath, NPM_CONFIG_OFFLINE: 'true', NPM_CONFIG_IGNORE_SCRIPTS: 'true', NPM_CONFIG_AUDIT: 'false', NPM_CONFIG_FUND: 'false', NPM_CONFIG_UPDATE_NOTIFIER: 'false', NPM_CONFIG_USERCONFIG: userConfig, NPM_CONFIG_GLOBALCONFIG: globalConfig, NPM_CONFIG_CACHE: path.join(temporary, 'npm-cache'), NO_COLOR: '1' });
const report = { schemaVersion: 1, generatedAt: new Date().toISOString(), node: process.version, publicationPerformed: false, networkRequired: false, packageCount: foundation.length + optional.length, packages: [], cleanConsumer: { status: 'not-run' }, summary: { status: 'running' } };
const reportFile = path.join(output, 'validation.json');
const save = () => writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
const json = filename => JSON.parse(readFileSync(filename, 'utf8'));

function inside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) throw new Error(`Refusing an operation outside ${root}`);
}
function removeOwn(target, root) {
  inside(root, target);
  if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error(`Refusing to recursively remove a symbolic link: ${target}`);
  rmSync(target, { recursive: true, force: true });
}
function compiler(directory) {
  for (const candidate of [path.join(directory, 'node_modules/typescript/bin/tsc'), path.join(repository, 'node_modules/typescript/bin/tsc'), path.join(repository, 'platform-api/node_modules/typescript/bin/tsc'), path.join(repository, 'packages/design-tokens/node_modules/typescript/bin/tsc')]) if (existsSync(candidate)) return candidate;
  throw new Error('No installed local TypeScript compiler. Install recorded dependencies before validation.');
}
function command(program, args, directory, logName, timeout = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd: directory, env: environment, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = ''; let exceeded = false;
    const collect = (field, text) => {
      if (field === 'stdout') stdout += text; else stderr += text;
      if (stdout.length + stderr.length > 8 * 1024 * 1024) { exceeded = true; child.kill('SIGTERM'); }
    };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', text => collect('stdout', text)); child.stderr.on('data', text => collect('stderr', text));
    const timer = setTimeout(() => { exceeded = true; child.kill('SIGTERM'); }, timeout);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer); writeFileSync(path.join(output, logName), stdout + (stderr ? `\n${stderr}` : ''));
      if (code !== 0 || exceeded) reject(new Error(`${logName}: command failed (${signal ?? code}${exceeded ? ', bounded limit exceeded' : ''}); inspect its saved log.`));
      else resolve({ stdout, stderr });
    });
  });
}
const node = (args, directory, logName, timeout) => command(process.execPath, args, directory, logName, timeout);
function assertNoSensitiveContent(filename, name) {
  const content = readFileSync(filename, 'utf8');
  // Match recognizable credential material, not ordinary API names such as
  // "secret", "token", "signature", or synthetic signing-key examples.
  const credentials = [
    /-----BEGIN (?:ENCRYPTED |RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
    /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{50,}\b/,
  ];
  if (credentials.some(pattern => pattern.test(content))) throw new Error(`Recognizable credential material in selected package file: ${name}`);
  if (!/\.(?:json|jsonl)$/i.test(name)) return;
  const inspect = value => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(inspect); return; }
    for (const key of ['_authToken', '_password', 'NODE_AUTH_TOKEN', 'AWS_SECRET_ACCESS_KEY']) {
      if (typeof value[key] === 'string' && value[key].trim()) throw new Error(`Credential configuration in selected package file: ${name}`);
    }
    if (['untrusted-browser-claim', 'server-ingress-observation'].includes(value.source) && Object.hasOwn(value, 'receivedAt') && (Object.hasOwn(value, 'claim') || Object.hasOwn(value, 'claims'))) throw new Error(`Raw staff evidence in selected package file: ${name}`);
    Object.values(value).forEach(inspect);
  };
  for (const text of name.endsWith('.jsonl') ? content.split(/\r?\n/).filter(Boolean) : [content]) {
    let value;
    try { value = JSON.parse(text); } catch { continue; }
    inspect(value);
  }
}
function assertSelectedTree(directory, prefix = '') {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    const reserved = /(?:^|\/)(?:node_modules|\.git|\.env(?:\.[^/]*)?|\.npmrc|\.aws|\.kube|\.state|\.eevee-state|test|tests|scripts|secrets|raw-evidence|staff-evidence|integrity-evidence|telemetry-dumps)(?:\/|$)/;
    const sensitiveFile = /(?:^|\/)(?:credentials|id_rsa|id_ed25519|(?:raw-|staff-|integrity-)?evidence\.(?:jsonl?|csv)|editor-lease\.json)$|\.(?:pem|p12|pfx|key|sqlite|sqlite3|db|log)$/i;
    if (entry.isSymbolicLink() || reserved.test(name) || sensitiveFile.test(name)) throw new Error(`Unexpected selected package content: ${name}`);
    if (entry.isDirectory()) assertSelectedTree(path.join(directory, entry.name), `${name}/`);
    else if (!entry.isFile()) throw new Error(`Unsupported selected package content: ${name}`);
    else assertNoSensitiveContent(path.join(directory, entry.name), name);
  }
}
function sanitizedManifest(manifest) {
  const result = structuredClone(manifest);
  delete result.devDependencies; delete result.scripts; delete result.workspaces; delete result.packageManager;
  result.files = ['dist', 'README.md', 'LICENSE', ...(manifest.exports?.['./integration-manifest.schema.json'] ? ['integration-manifest.schema.json'] : [])];
  for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [name, version] of Object.entries(result[section] ?? {})) if (typeof version !== 'string' || /^(?:file:|link:|workspace:|\.{1,2}\/|[A-Za-z]:[\\/])/.test(version)) throw new Error(`Unpublished local dependency in ${manifest.name}: ${section}.${name}`);
  }
  return result;
}
function exportedPaths(value) {
  if (typeof value === 'string') return value.startsWith('./') ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(exportedPaths);
  if (value && typeof value === 'object') return Object.values(value).flatMap(exportedPaths);
  return [];
}

async function validatePackage(directoryName) {
  const directory = path.join(repository, 'packages', directoryName); const manifest = json(path.join(directory, 'package.json'));
  const record = { directory: `packages/${directoryName}`, name: manifest.name, version: manifest.version, tier: foundation.includes(directoryName) ? 'foundation' : 'optional-module', private: manifest.private === true, publishableManifest: manifest.private !== true, status: 'running', build: { status: 'not-run' }, typecheck: { status: 'not-run' }, tests: { status: 'not-run' }, artifact: null };
  report.packages.push(record); save();
  try {
    const tsc = compiler(directory); const dist = path.join(directory, 'dist'); removeOwn(dist, directory);
    await node([tsc, '-p', 'tsconfig.json', '--pretty', 'false'], directory, `${directoryName}-build.log`);
    if (directoryName === 'design-tokens') await node(['scripts/build-css.mjs'], directory, `${directoryName}-css.log`);
    if (directoryName === 'platform-ui') await node(['scripts/copy-css.mjs'], directory, `${directoryName}-css.log`);
    record.build = { status: 'passed', compiler: path.relative(repository, tsc).replaceAll('\\', '/') };
    await node([tsc, '-p', 'tsconfig.json', '--noEmit', '--pretty', 'false'], directory, `${directoryName}-typecheck.log`);
    record.typecheck = { status: 'passed' };
    const tests = existsSync(path.join(directory, 'test')) ? readdirSync(path.join(directory, 'test')).filter(name => /\.test\.(?:c?js|mjs)$/.test(name)).sort().map(name => `test/${name}`) : [];
    if (tests.length) {
      const result = await node(['--test', '--test-reporter=tap', ...tests], directory, `${directoryName}-tests.log`);
      const count = key => Number(new RegExp(`^# ${key} (\\d+)\\s*$`, 'm').exec(result.stdout)?.[1] ?? 0);
      record.tests = { status: 'passed', files: tests, total: count('tests'), passed: count('pass'), failed: count('fail'), skipped: count('skipped') };
    } else record.tests = { status: 'not-defined', files: [], total: 0, passed: 0, note: 'This package declares no existing node:test suite; build/types and packed-consumer checks still apply.' };
    const stage = path.join(temporary, 'staging', directoryName); mkdirSync(stage, { recursive: true });
    assertSelectedTree(dist); cpSync(dist, path.join(stage, 'dist'), { recursive: true });
    if (manifest.exports?.['./integration-manifest.schema.json']) cpSync(path.join(directory, 'integration-manifest.schema.json'), path.join(stage, 'integration-manifest.schema.json'));
    if (existsSync(path.join(directory, 'README.md'))) cpSync(path.join(directory, 'README.md'), path.join(stage, 'README.md'));
    const packageLicense = path.join(directory, 'LICENSE');
    const rootLicense = path.join(repository, 'LICENSE');
    const licenseSource = existsSync(packageLicense) ? packageLicense : existsSync(rootLicense) ? rootLicense : null;
    if (licenseSource) cpSync(licenseSource, path.join(stage, 'LICENSE'));
    const packedManifest = sanitizedManifest(manifest); writeFileSync(path.join(stage, 'package.json'), JSON.stringify(packedManifest, null, 2) + '\n');
    assertSelectedTree(stage);
    for (const entry of [manifest.main, manifest.types, ...exportedPaths(manifest.exports)].filter(Boolean)) {
      const relative = String(entry).replace(/^\.\//, '');
      if (!relative.includes('*') && !existsSync(path.join(stage, relative))) throw new Error(`Missing packed public entry: ${relative}`);
    }
    const result = await node([npmCli, 'pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', output], stage, `${directoryName}-pack.log`, 60000);
    const data = JSON.parse(result.stdout); if (!Array.isArray(data) || data.length !== 1) throw new Error('npm pack returned an unexpected manifest');
    const pack = data[0]; if (typeof pack.filename !== 'string' || path.basename(pack.filename) !== pack.filename) throw new Error('Unsafe npm archive filename');
    const bytes = readFileSync(path.join(output, pack.filename)); const sha512 = createHash('sha512').update(bytes).digest('base64'); const sha1 = createHash('sha1').update(bytes).digest('hex');
    if (pack.integrity !== `sha512-${sha512}` || pack.shasum !== sha1) throw new Error('npm pack integrity does not match the actual archive bytes');
    for (const entry of pack.files ?? []) if (!(entry.path === 'package.json' || entry.path === 'README.md' || entry.path === 'LICENSE' || entry.path.startsWith('dist/'))) throw new Error(`Unexpected archive entry: ${entry.path}`);
    record.artifact = { filename: pack.filename, size: bytes.length, integrity: pack.integrity, sha512, shasum: sha1, files: (pack.files ?? []).map(value => value.path), license: { expression: manifest.license ?? null, source: licenseSource === packageLicense ? 'package LICENSE' : licenseSource ? 'repository LICENSE' : null }, sourceManifestUnchanged: true, devDependenciesRemoved: true, lifecycleScriptsRemoved: true, selectedSourceSensitiveContentCheck: 'passed' };
    record.status = 'passed';
  } catch (error) { record.status = 'failed'; record.error = error.message; }
  save(); console.log(`${record.status.toUpperCase()} ${record.name}@${record.version}`);
}

function copyInstalledPeer(name) {
  const require = createRequire(path.join(repository, 'packages/platform-ui/package.json'));
  let filename;
  try { filename = require.resolve(`${name}/package.json`); } catch { return null; }
  const destination = path.join(consumer, 'node_modules', ...name.split('/')); mkdirSync(path.dirname(destination), { recursive: true });
  cpSync(path.dirname(filename), destination, { recursive: true, dereference: true });
  return { name, version: json(filename).version, source: 'existing package-local development installation; no network install' };
}

async function validateConsumer() {
  if (report.packages.some(record => record.status !== 'passed')) { report.cleanConsumer = { status: 'not-run', reason: 'At least one package failed source/package validation.' }; return; }
  writeFileSync(path.join(consumer, 'package.json'), JSON.stringify({ name: 'synthetic-eevee-clean-consumer', private: true, type: 'module' }) + '\n');
  for (const record of report.packages) {
    const destination = path.join(consumer, 'node_modules', ...record.name.split('/')); mkdirSync(destination, { recursive: true });
    await tar.x({ file: path.join(output, record.artifact.filename), cwd: destination, strip: 1, strict: true, preservePaths: false, filter: (name, entry) => {
      if (!name.startsWith('package/') || name.split('/').some(part => part === '..') || !['File', 'Directory'].includes(entry.type)) throw new Error(`Unsafe npm archive entry: ${name}`);
      return true;
    } });
    const manifest = json(path.join(destination, 'package.json'));
    if (manifest.devDependencies || manifest.scripts || JSON.stringify([manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies]).includes('file:')) throw new Error(`Packed manifest leaked a local/development dependency: ${record.name}`);
  }
  const peers = ['react', 'react-dom', '@types/react', '@types/react-dom', 'csstype', '@types/prop-types', 'scheduler'].map(copyInstalledPeer).filter(Boolean);
  if (!peers.some(peer => peer.name === 'react') || !peers.some(peer => peer.name === 'react-dom')) throw new Error('Existing platform-ui React/ReactDOM peers are required for the offline clean-consumer SSR check.');
  const names = report.packages.map(record => record.name);
  const smoke = `import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);const names=${JSON.stringify(names)};const loaded={};
for(const name of names){const namespace=await import(name);loaded[name]=namespace.default??namespace;assert.ok(Object.keys(namespace).length>0,name);assert.ok(fileURLToPath(import.meta.resolve(name)).startsWith(fileURLToPath(new URL('./node_modules/',import.meta.url))),name+' resolves outside clean consumer');}
const auth=loaded['@cocsi-mg/eevee-platform-auth'];const principal=auth.createPrincipal({application:'consumer',realm:'synthetic'},{subject:7});assert.equal(principal.subject,'7');assert.equal(auth.createPermissionPolicy({application:'consumer',realm:'synthetic'}).allows(principal,'execution:run'),false);
assert.equal(loaded['@cocsi-mg/eevee-platform-runtime'].canonical({b:2,a:1}),'{"a":1,"b":2}');
assert.equal(loaded['@eevee/execution-contracts'].EXECUTION_COMMAND_QUEUE,'execution-commands');
assert.equal(typeof loaded['@cocsi-mg/eevee-integration-module'].createIntegrationModuleClient,'function');
assert.equal(loaded['@cocsi-mg/eevee-integration-module'].parseIntegrationManifest({version:1,id:'sample',label:'Sample',description:'Sample integration',icon:'puzzle',activities:'learning',launch:'activity/{activityId}?classId={classId}'}).id,'sample');
assert.equal(typeof loaded['@cocsi-mg/eevee-file-storage'].issueFileStorageGrant,'function');
assert.equal(typeof loaded['@cocsi-mg/eevee-platform-extensions'].TrustedExtensionRegistry,'function');
const React=await import('react');const server=await import('react-dom/server');const ui=loaded['@cocsi-mg/eevee-platform-ui'];const html=server.renderToStaticMarkup(React.createElement(ui.Panel,{title:'Packed UI'},React.createElement(ui.Button,null,'Synthetic action')));assert.ok(html.includes('Packed UI'));assert.ok(html.includes('<button'));
for(const name of ['@cocsi-mg/eevee-design-tokens/tokens.css','@cocsi-mg/eevee-platform-ui/styles.css'])assert.ok(readFileSync(require.resolve(name),'utf8').length>0);
console.log(JSON.stringify({packages:names,react:React.version,ssr:true,localSourceImports:false}));
`;
  writeFileSync(path.join(consumer, 'smoke.mjs'), smoke);
  await node(['smoke.mjs'], consumer, 'clean-consumer-runtime.log');
  const imports = names.map((name, index) => `import * as package${index} from ${JSON.stringify(name)};`).join('\n');
  writeFileSync(path.join(consumer, 'types.tsx'), `${imports}\nimport * as React from 'react';import {Surface,Panel,Button} from '@cocsi-mg/eevee-platform-ui';const component=<Surface><Panel title="Packed types"><Button loading loadingLabel="Loading">Action</Button></Panel></Surface>;void component;\n`);
  writeFileSync(path.join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], module: 'NodeNext', moduleResolution: 'NodeNext', jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: false, types: ['react'] }, include: ['types.tsx'] }, null, 2));
  await node([compiler(path.join(repository, 'packages/platform-ui')), '-p', 'tsconfig.json', '--pretty', 'false'], consumer, 'clean-consumer-types.log');
  report.cleanConsumer = { status: 'passed', installedFrom: 'locally packed archives extracted into an otherwise clean temporary consumer', peerSources: peers, runtime: 'native Node24 imports and React SSR', types: 'strict NodeNext declaration check with skipLibCheck=false', networkInstallPerformed: false };
  for (const record of report.packages) record.cleanConsumer = { status: 'passed' };
}

try {
  save();
  for (const directory of [...foundation, ...optional]) await validatePackage(directory);
  try { await validateConsumer(); } catch (error) { report.cleanConsumer = { status: 'failed', error: error.message }; }
  report.summary = { status: report.packages.every(record => record.status === 'passed') && report.cleanConsumer.status === 'passed' ? 'passed' : 'failed', existingTestsPassed: report.packages.reduce((sum, record) => sum + (record.tests.passed ?? 0), 0), foundationPackages: foundation.length, optionalPackages: optional.length, publicationPerformed: false };
  save(); console.log(`Validation ${report.summary.status}: ${reportFile}`);
  if (report.summary.status !== 'passed') process.exitCode = 1;
} finally {
  // temporary is generated by mkdtemp; verify the exact parent before cleanup.
  if (path.dirname(temporary) !== path.resolve(os.tmpdir()) || !path.basename(temporary).startsWith('eevee-platform-packages-')) throw new Error('Unexpected temporary cleanup path.');
  rmSync(temporary, { recursive: true, force: true });
}
