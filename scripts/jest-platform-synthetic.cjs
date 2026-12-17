const path = require('node:path');
const repository = path.resolve(__dirname, '..');
const config = require('../assignment-runner/package.json').jest;
const shared = {
  '@cocsi-mg/eevee-platform-runtime': path.join(repository, 'packages/platform-runtime/dist'),
  '@cocsi-mg/eevee-file-storage': path.join(repository, 'packages/file-storage/dist'),
  '@eevee/execution-contracts': path.join(repository, 'packages/execution-contracts/dist'),
};
module.exports = { ...config, rootDir: path.join(repository, 'assignment-runner/src'),
  moduleNameMapper: { ...config.moduleNameMapper,
    ...Object.fromEntries(Object.entries(shared).map(([name, target]) => [`^${name}$`, target])) },
  transform: { '^.+\\.ts$': [path.join(repository, 'assignment-runner/node_modules/ts-jest'), {
    tsconfig: { baseUrl: path.join(repository, 'assignment-runner'),
      paths: { ...Object.fromEntries(Object.entries(shared).map(([name, target]) => [name, [target]])), 'src/*': ['src/*'] } },
  }] },
};
