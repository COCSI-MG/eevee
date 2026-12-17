const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const {
  distDirectory,
  entry,
  stylesPath,
  runtimes,
  loadUI,
} = require('./helpers.cjs');
for (const runtime of runtimes) {
  test(
    runtime.name +
      ': SSR preserves named panels, native buttons and live feedback',
    () => {
      const React = runtime.require('react'),
        h = React.createElement,
        { renderToStaticMarkup } = runtime.require('react-dom/server'),
        ui = loadUI(runtime);
      const html = renderToStaticMarkup(
        h(
          ui.Surface,
          { 'aria-label': 'Synthetic foundation' },
          h(
            ui.Panel,
            { title: 'First', description: 'Description' },
            'Content',
          ),
          h(ui.Panel, { title: 'Second', headingLevel: 3 }, 'Other'),
          h(ui.Button, null, 'Execute'),
          h(ui.Button, { disabled: true }, 'Disabled'),
          h(ui.Button, { loading: true, loadingLabel: 'Loading' }, 'Execute'),
          h(ui.StatusMessage, { kind: 'error' }, '<script>synthetic</script>'),
          h(ui.StatusMessage, { kind: 'loading' }, 'Loading status'),
        ),
      );
      const names = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map(
        (x) => x[1],
      );
      assert.equal(names.length, 2);
      assert.notEqual(names[0], names[1]);
      for (const id of names) assert.ok(html.includes('id="' + id + '"'));
      assert.match(html, /<h3[^>]*>Second<\/h3>/);
      assert.match(html, /<button[^>]*type="button"[^>]*>Execute<\/button>/);
      assert.match(
        html,
        /<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>Loading<\/button>/,
      );
      assert.match(html, /role="alert"/);
      assert.match(html, /role="status"/);
      assert.ok(!html.includes('<script>synthetic'));
      assert.ok(html.includes('&lt;script&gt;synthetic'));
    },
  );
  test(
    runtime.name +
      ': declaration contract typechecks against consumer React types',
    () => {
      const fixture = path.join(
        runtime.root,
        'platform-ui-synthetic-types.tsx',
      );
      const source = `import * as React from 'react';import {Surface,Panel,Button,StatusMessage} from ${JSON.stringify(entry.replace(/\\/g, '/'))};const ref=React.createRef<HTMLButtonElement>();const view=<Surface aria-label="Fixture"><Panel title="Panel" headingLevel={3}><Button ref={ref} loading loadingLabel="Loading" onClick={e=>{e.currentTarget.disabled=true;}}>Execute</Button><StatusMessage kind="error" action={<Button variant="secondary">Retry</Button>}>Error</StatusMessage></Panel></Surface>;
// @ts-expect-error unknown visual variant must not silently become a contract
const invalid=<Button variant="danger"/>;
// @ts-expect-error panel requires accessible title
const unnamed=<Panel/>;`;
      const options = {
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        jsx: ts.JsxEmit.ReactJSX,
        baseUrl: runtime.root,
        paths: {
          react: ['node_modules/@types/react/index.d.ts'],
          'react/jsx-runtime': ['node_modules/@types/react/jsx-runtime.d.ts'],
        },
        types: ['react'],
        typeRoots: [path.join(runtime.root, 'node_modules/@types')],
      };
      const host = ts.createCompilerHost(options),
        read = host.readFile.bind(host),
        exists = host.fileExists.bind(host);
      host.readFile = (file) =>
        path.resolve(file) === fixture ? source : read(file);
      host.fileExists = (file) =>
        path.resolve(file) === fixture || exists(file);
      const program = ts.createProgram([fixture], options, host),
        errors = ts.getPreEmitDiagnostics(program);
      assert.equal(
        errors.length,
        0,
        ts.formatDiagnosticsWithColorAndContext(errors, {
          getCanonicalFileName: (x) => x,
          getCurrentDirectory: () => runtime.root,
          getNewLine: () => '\n',
        }),
      );
    },
  );
}
test('styles require opt-in theme and ship the client boundary without framework dependencies', () => {
  const css = fs.readFileSync(stylesPath, 'utf8');
  for (const selector of css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('}')
    .filter((x) => x.trim())
    .map((x) => x.split('{')[0].trim()))
    assert.ok(selector.startsWith(':where([data-platform-theme])'), selector);
  assert.match(fs.readFileSync(entry, 'utf8'), /^['"]use client['"]/);
  const builtModules = fs
    .readdirSync(distDirectory, { recursive: true })
    .filter((file) => file.endsWith('.js'));
  assert.ok(builtModules.length > 1);
  for (const file of builtModules) {
    const code = fs.readFileSync(path.join(distDirectory, file), 'utf8');
    for (const [, specifier] of code.matchAll(/from\s+['"]([^'"]+)['"]/g))
      assert.ok(
        specifier === 'react' ||
          specifier === 'react/jsx-runtime' ||
          (specifier.startsWith('./') && specifier.endsWith('.js')) ||
          (specifier.startsWith('../') && specifier.endsWith('.js')),
        file + ' imports ' + specifier,
      );
  }
});
