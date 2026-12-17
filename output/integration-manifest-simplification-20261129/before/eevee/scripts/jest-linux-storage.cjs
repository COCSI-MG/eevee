// Run the real storage integrations without Next's platform-specific SWC.
// Used inside a disposable Linux container with read-only source and /tmp cache.
const path = require('node:path');
const repository = path.resolve(__dirname, '..');
const component = process.env.EEVEE_STORAGE_TEST_COMPONENT;
if (!['front', 'platform-api'].includes(component)) throw new Error('Select front or platform-api');
const shared = Object.fromEntries(['platform-auth', 'file-storage', 'platform-runtime', 'learning-module-contracts']
  .map(name => [`@cocsi-mg/eevee-${name}`, path.join(repository, 'packages', name, 'dist')]));
shared['@eevee/execution-contracts'] = path.join(repository, 'packages/execution-contracts/dist');
module.exports = {
  rootDir: path.join(repository, component),
  testEnvironment: 'node',
  testMatch: [component === 'front'
    ? '<rootDir>/src/app/integration/file-storage-api/source-storage.test.ts'
    : '<rootDir>/src/file-storage/source-storage.spec.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1', '^src/(.*)$': '<rootDir>/src/$1',
    ...Object.fromEntries(Object.entries(shared).map(([name, target]) => [`^${name}$`, target])) },
  transform: { '^.+\\.tsx?$': [path.join(repository, 'platform-api/node_modules/ts-jest'), {
    tsconfig: { target: 'ES2022', module: 'CommonJS', moduleResolution: 'Node',
      esModuleInterop: component === 'front', experimentalDecorators: true, emitDecoratorMetadata: true,
      skipLibCheck: true, jsx: 'react-jsx', strict: false, baseUrl: repository,
      paths: { ...Object.fromEntries(Object.entries(shared).map(([name, target]) => [name, [target]])),
        'src/*': [path.join(repository, component, 'src/*')], '@/*': [path.join(repository, component, 'src/*')] } },
  }] },
};
