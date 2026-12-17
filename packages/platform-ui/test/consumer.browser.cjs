const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { entry, stylesPath, tokensCssPath, runtimes } = require('./helpers.cjs');
test('actual ESPEON adapter builds with one React runtime and renders shared accessible components', async () => {
  const runtime = runtimes[0],
    viteRoot = path.dirname(runtime.require.resolve('vite/package.json'));
  const { build } = await import(
    pathToFileURL(path.join(viteRoot, 'dist/node/index.js')).href
  );
  const envDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'platform-ui-empty-env-'),
  );
  let server, browser;
  try {
    const result = await build({
      root: runtime.root,
      envDir,
      logLevel: 'warn',
      // ESPEON depends on a registry copy of these packages; point the build
      // at this repository's freshly built dist output instead.
      resolve: {
        alias: [
          { find: /^@cocsi-mg\/eevee-platform-ui$/, replacement: entry },
          {
            find: /^@cocsi-mg\/eevee-platform-ui\/styles\.css$/,
            replacement: stylesPath,
          },
          {
            find: /^@cocsi-mg\/eevee-design-tokens\/tokens\.css$/,
            replacement: tokensCssPath,
          },
        ],
      },
      plugins: [
        {
          name: 'synthetic-consumer-entry',
          resolveId(id) {
            if (id === 'virtual:foundation-consumer')
              return '\0foundation-consumer';
          },
          load(id) {
            if (id === '\0foundation-consumer')
              // FoundationModuleCards renders react-router <Link>s, so it
              // needs a router context like the real ESPEON app provides.
              return `import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import FoundationModuleCards from ${JSON.stringify(path.join(runtime.root, 'src/platform/FoundationModuleCards.jsx').replace(/\\/g, '/'))};createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(FoundationModuleCards)));`;
          },
        },
      ],
      build: {
        write: false,
        rollupOptions: {
          input: 'virtual:foundation-consumer',
          output: { entryFileNames: 'consumer.js' },
        },
      },
    });
    const output = Array.isArray(result)
      ? result.flatMap((x) => x.output)
      : result.output;
    const modules = output
      .filter((x) => x.type === 'chunk')
      .flatMap((x) => Object.keys(x.modules))
      .map((x) => x.replace(/\\/g, '/'));
    const reactModules = modules.filter((x) =>
      x.includes('/node_modules/react/'),
    );
    assert.ok(reactModules.length > 0);
    assert.ok(
      reactModules.every((x) =>
        x.includes('/ESPEON/frontend/node_modules/react/'),
      ),
      reactModules.join('\n'),
    );
    assert.ok(
      modules.some((x) =>
        x.includes('/eevee/packages/platform-ui/dist/components/'),
      ),
      modules.join('\n'),
    );
    const assets = new Map(
      output.map((x) => [
        '/' + x.fileName,
        x.type === 'chunk' ? x.code : x.source,
      ]),
    );
    const styles = output
      .filter((x) => x.fileName.endsWith('.css'))
      .map((x) => '<link rel="stylesheet" href="/' + x.fileName + '">')
      .join('');
    server = http.createServer((req, res) => {
      if (req.url === '/') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(
          '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>ESPEON foundation fixture</title>' +
            styles +
            '</head><body><main><div id="root"></div></main><script type="module" src="/consumer.js"></script></body></html>',
        );
      } else if (assets.has(req.url)) {
        res.setHeader(
          'Content-Type',
          req.url.endsWith('.css') ? 'text/css' : 'application/javascript',
        );
        res.end(assets.get(req.url));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({
      executablePath:
        process.env.PLATFORM_UI_CHROME ||
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      headless: true,
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(origin + '/')
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin);
    await page
      .getByRole('heading', { level: 1, name: 'Módulos ESPEON' })
      .waitFor();
    // ESPEON now also renders its SQL worker demo Panel. The fixture serves no
    // API, so its catalog request fails and settles into an error alert.
    await page
      .getByRole('article', { name: 'Exercícios SQL: ESPEON + EEVEE' })
      .getByRole('alert')
      .waitFor();
    assert.equal(await page.locator('.ep-ui-panel').count(), 2);
    assert.equal(await page.getByRole('article').count(), 2);
    assert.equal(await page.getByRole('button').count(), 0);
    assert.equal(await page.locator('.ep-ui-surface').count(), 1);
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const audit = await page.evaluate(() =>
      axe.run(document, {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'],
        },
      }),
    );
    assert.deepEqual(
      audit.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
      [],
    );
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise((r) => server.close(r));
    await fs.rmdir(envDir);
  }
});
