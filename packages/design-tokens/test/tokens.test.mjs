// Runs against the built package (`npm run build` first), resolved through
// its own `exports` map exactly as a consumer would.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as tokensModule from '@cocsi-mg/eevee-design-tokens';
import { designTokens } from '@cocsi-mg/eevee-design-tokens';

const require = createRequire(import.meta.url);
const tokensCss = readFileSync(
  require.resolve('@cocsi-mg/eevee-design-tokens/tokens.css'),
  'utf8',
);

const expectedCustomProperties = {
  '--platform-color-surface': '#ffffff',
  '--platform-color-text': '#172033',
  '--platform-color-muted': '#526078',
  '--platform-color-border': '#cbd5e1',
  '--platform-color-accent': '#1d4ed8',
  '--platform-color-on-accent': '#ffffff',
  '--platform-color-disabled-surface': '#f1f5f9',
  '--platform-color-error': '#991b1b',
  '--platform-color-success': '#166534',
  '--platform-color-focus': '#2563eb',
  '--platform-radius': '0.5rem',
  '--platform-space-unit': '0.25rem',
};

function parseRules(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...withoutComments.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(
    ([, selector, body]) => ({
      selector: selector.trim(),
      declarations: Object.fromEntries(
        body
          .split(';')
          .map((declaration) => declaration.trim())
          .filter(Boolean)
          .map((declaration) => {
            const separator = declaration.indexOf(':');
            return [
              declaration.slice(0, separator).trim(),
              declaration.slice(separator + 1).trim(),
            ];
          }),
      ),
    }),
  );
}

test('runtime exports only the frozen token object', () => {
  assert.deepEqual(Object.keys(tokensModule), ['designTokens']);
  assert.ok(Object.isFrozen(designTokens));
});

test('tokens.css is a single opt-in rule with the public custom properties', () => {
  const rules = parseRules(tokensCss);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].selector, '[data-platform-theme="foundation"]');
  assert.deepEqual(rules[0].declarations, expectedCustomProperties);
});

test('tokens.css values match the TypeScript token object', () => {
  const [rule] = parseRules(tokensCss);
  const cssValues = Object.values(rule.declarations);
  assert.deepEqual(cssValues, Object.values(designTokens));
  assert.equal(
    Object.keys(rule.declarations).length,
    Object.keys(designTokens).length,
  );
});
