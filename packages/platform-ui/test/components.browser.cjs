const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { chromium } = require('playwright');
const { entry, runtimes, css } = require('./helpers.cjs');
for (const runtime of runtimes)
  test(
    runtime.name +
      ': keyboard, disabled/loading/error, focus, axe accessibility',
    async () => {
      const fixture = `import React from 'react';import {createRoot}from'react-dom/client';import{Surface,Panel,Button,StatusMessage}from ${JSON.stringify(entry.replace(/\\/g, '/'))};const h=React.createElement;function App(){const[count,setCount]=React.useState(0),[status,setStatus]=React.useState('error');window.resolveSynthetic=()=>setStatus('success');return h(Surface,{'aria-labelledby':'fixture-title'},h('h1',{id:'fixture-title'},'Fundação sintética'),h(Button,{id:'action',onClick:()=>setCount(n=>n+1)},'Executar'),h('span',{'data-count':count},'Execuções: '+count),h(Button,{id:'disabled',disabled:true},'Indisponível'),h(Button,{id:'loading',loading:true,loadingLabel:'Executando…'},'Executar'),h(Panel,{title:'Painel de módulo',description:'Conteúdo sintético; nenhuma execução real'},h(Button,{id:'after',variant:'secondary'},'Próxima ação')),h(StatusMessage,{kind:status,action:status==='error'?h(Button,{id:'retry',onClick:()=>setStatus('loading')},'Tentar novamente'):null},status==='error'?'Falha sintética':status==='loading'?'Carregando dados sintéticos':'Concluído'));}createRoot(document.getElementById('root')).render(h(React.StrictMode,null,h(App)));`;
      const js = (
        await esbuild.build({
          stdin: {
            contents: fixture,
            resolveDir: path.dirname(entry),
            loader: 'js',
          },
          bundle: true,
          write: false,
          platform: 'browser',
          format: 'iife',
          alias: {
            react: path.dirname(runtime.require.resolve('react/package.json')),
            'react-dom': path.dirname(
              runtime.require.resolve('react-dom/package.json'),
            ),
          },
          define: { 'process.env.NODE_ENV': '"development"' },
          logLevel: 'silent',
        })
      ).outputFiles[0].text;
      const server = http.createServer((req, res) => {
        if (req.url === '/bundle.js') {
          res.setHeader('Content-Type', 'application/javascript');
          res.end(js);
        } else if (req.url === '/styles.css') {
          res.setHeader('Content-Type', 'text/css');
          res.end(css);
        } else {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(
            '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>UI synthetic fixture</title><link rel="stylesheet" href="/styles.css"></head><body><main><div id="root"></div></main><script src="/bundle.js"></script></body></html>',
          );
        }
      });
      let browser;
      try {
        await new Promise((r) => server.listen(0, '127.0.0.1', r));
        const origin = 'http://127.0.0.1:' + server.address().port;
        const executablePath =
          process.env.PLATFORM_UI_CHROME ||
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
        assert.ok(
          fs.existsSync(executablePath),
          'Set PLATFORM_UI_CHROME to an installed Chrome executable; this test never downloads a browser.',
        );
        browser = await chromium.launch({ executablePath, headless: true });
        const page = await browser.newPage();
        const failures = [];
        page.on('pageerror', (e) => failures.push(e.message));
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
          .getByRole('button', { name: 'Executar', exact: true })
          .waitFor();
        await page.keyboard.press('Tab');
        assert.equal(await page.locator(':focus').getAttribute('id'), 'action');
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.querySelector('[data-count]').dataset.count === '1',
        );
        await page.keyboard.press('Space');
        await page.waitForFunction(
          () => document.querySelector('[data-count]').dataset.count === '2',
        );
        assert.equal(
          await page
            .locator('#action')
            .evaluate((el) => getComputedStyle(el).outlineStyle),
          'solid',
        );
        assert.equal(await page.locator('#disabled').isDisabled(), true);
        assert.equal(await page.locator('#loading').isDisabled(), true);
        assert.equal(
          await page.locator('#loading').getAttribute('aria-busy'),
          'true',
        );
        await page.keyboard.press('Tab');
        assert.equal(await page.locator(':focus').getAttribute('id'), 'after');
        await page.keyboard.press('Tab');
        assert.equal(await page.locator(':focus').getAttribute('id'), 'retry');
        await page.addScriptTag({
          path: require.resolve('axe-core/axe.min.js'),
        });
        const audit = () =>
          page.evaluate(() =>
            axe.run(document, {
              runOnly: {
                type: 'tag',
                values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'],
              },
            }),
          );
        let result = await audit();
        assert.deepEqual(
          result.violations.map((x) => ({
            id: x.id,
            nodes: x.nodes.map((n) => n.target),
          })),
          [],
        );
        await page.keyboard.press('Enter');
        await page
          .getByRole('status')
          .filter({ hasText: 'Carregando dados sintéticos' })
          .waitFor();
        result = await audit();
        assert.equal(result.violations.length, 0);
        await page.evaluate(() => window.resolveSynthetic());
        await page
          .getByRole('status')
          .filter({ hasText: 'Concluído' })
          .waitFor();
        assert.equal(await page.getByRole('alert').count(), 0);
        assert.deepEqual(failures, []);
      } finally {
        if (browser) await browser.close();
        await new Promise((r) => server.close(r));
      }
    },
  );
