import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.env.npm_execpath;
const childEnv = { ...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH??''}` };
if (!npm || !existsSync(npm)) throw new Error('Run this helper through npm run build:shared.');
for (const name of ['design-tokens', 'platform-auth', 'learning-module-contracts', 'learning-workspace', 'platform-ui']) {
  const cwd = path.join(root, '../eevee/packages', name);
  if (!existsSync(path.join(cwd, 'package.json'))) throw new Error(`Missing sibling EEVEE package: ${name}`);
  if (!existsSync(path.join(cwd, 'node_modules/typescript/bin/tsc'))) {
    const install = spawnSync(process.execPath, [npm, existsSync(path.join(cwd, 'package-lock.json')) ? 'ci' : 'install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd, stdio: 'inherit', env: childEnv });
    if (install.status !== 0) process.exit(install.status ?? 1);
  }
  const build = spawnSync(process.execPath, [npm, 'run', 'build'], { cwd, stdio: 'inherit', env: childEnv });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
