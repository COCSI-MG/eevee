const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const tsc = require.resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.json'], { stdio: 'inherit' });
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.json', '--module', 'CommonJS', '--moduleResolution', 'Node', '--outDir', 'dist-cjs'], { stdio: 'inherit' });
writeFileSync('dist-cjs/package.json', '{"type":"commonjs"}\n');
