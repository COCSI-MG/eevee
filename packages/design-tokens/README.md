# Portable design tokens 0.2

Small CSS custom-property and JavaScript primitives, with no React, Next, Vite or
Tailwind dependency. The CSS is inert unless a subtree uses
`data-platform-theme="foundation"`; it has no reset or global selector. Import
explicitly, then consume `var(--platform-color-text)` etc inside that subtree.

ESPEON React18/Vite6/Tailwind4 and EEVEE React19/Next15/Tailwind3 retain their own
components and global styles. This package does not unify framework versions or
force a stylesheet rewrite. It is a small foundation palette, not a full audited
accessible design system; component interaction, focus behavior and contrast in
actual composed surfaces still require application validation.

## Usage

```js
// Scoped CSS custom properties (side-effect import, once per app).
import '@cocsi-mg/eevee-design-tokens/tokens.css';

// The same values as a frozen, typed object (e.g. for canvas, charts, tests).
import { designTokens } from '@cocsi-mg/eevee-design-tokens';

designTokens.colorAccent; // '#1d4ed8'
```

```html
<section data-platform-theme="foundation">
  <p style="color: var(--platform-color-muted)">Themed subtree</p>
</section>
```

| Token key              | CSS custom property                 |
| ---------------------- | ----------------------------------- |
| `colorSurface`         | `--platform-color-surface`          |
| `colorText`            | `--platform-color-text`             |
| `colorMuted`           | `--platform-color-muted`            |
| `colorBorder`          | `--platform-color-border`           |
| `colorAccent`          | `--platform-color-accent`           |
| `colorOnAccent`        | `--platform-color-on-accent`        |
| `colorDisabledSurface` | `--platform-color-disabled-surface` |
| `colorError`           | `--platform-color-error`            |
| `colorSuccess`         | `--platform-color-success`          |
| `colorFocus`           | `--platform-color-focus`            |
| `radius`               | `--platform-radius`                 |
| `spaceUnit`            | `--platform-space-unit`             |

The type helpers `DesignTokens` and `DesignTokenName` are exported for
TypeScript consumers (type-only; the runtime export is just `designTokens`).

## Package structure

```
src/
  tokens.ts            single source of truth: the frozen `designTokens` object
  index.ts             public entry (re-exports)
scripts/
  clean.mjs            removes dist/
  css-variables.mjs    token key -> `--platform-*` name mapping and CSS renderer
  build-css.mjs        generates dist/tokens.css from the compiled tokens
test/
  tokens.test.mjs      checks the built package: exports, frozen object, CSS
dist/                  build output (published; not committed)
```

`tokens.css` is generated from `src/tokens.ts`, so the CSS and the JS object
cannot drift; edit token values only in `src/tokens.ts`. The test also pins the
public custom-property names and values.

## Development

From this package directory:

```
npm ci
npm run build       # clean, tsc -> dist/*.js + .d.ts, generate dist/tokens.css
npm test            # runs against dist/ through the package exports map
npm run lint        # eslint (typescript-eslint, type-checked) for src, scripts, tests
npm run typecheck   # tsc --noEmit
npm run format      # prettier, using ../.prettierrc
```

The published tarball contains only `dist/` and this README
(`npm pack --dry-run` lists it). `prepublishOnly` runs the build and tests.
