# Platform UI foundation 0.2

Small shared React primitives for EEVEE and ESPEON. This package contains actual reusable components, not just tokens or metadata. It has no Next/Vite/Tailwind, router, account, permission, execution or data-fetching dependency. React is a peer, never bundled into the shipped code; React 18.3.1 and 19.1.0 are verified runtimes. Its entry retains `use client` for Next app-router use.

## Components

- `Surface`: an opt-in themed section; the host supplies its accessible label/heading, app copy and layout. Inherits host typography. Style rules never reset body, root or other components.
- `Panel`: an article with a required textual title, configurable heading level, optional description/footer and unique useId-based accessible names. No implicit click interaction.
- `Button`: native button with `type=button` default, forwarded DOM ref and normal HTML props. Primary/secondary variants, disabled and loading states. Loading prevents activation and sets aria-busy; host supplies localized loadingLabel (or keeps the action label). Native Enter/Space and tab behavior are preserved. Icon-only buttons require an accessible label from the host.
- `StatusMessage`: info/loading/success use role=status; error uses role=alert. Optional host-owned action slot can contain a retry Button. Text alone never changes authorization or starts work. No animation, automatic focus, timers or requests.

Prop types are exported alongside the components: `SurfaceProps`, `PanelProps`, `ButtonProps`, `StatusMessageProps`, plus the helper unions `HeadingLevel`, `ButtonVariant` and `StatusKind`.

The Panel/Surface composition follows EEVEE `front/src/components/ui/card.tsx`, Button follows its native button/disabled/focus contract, and feedback follows ESPEON `frontend/src/components/Alert.jsx`. Existing specialized EEVEE Radix/asChild and app components are not replaced. Tokens add only scoped foreground/disabled/error/success variables.

## Consumer usage

```jsx
import {
  Surface,
  Panel,
  Button,
  StatusMessage,
} from '@cocsi-mg/eevee-platform-ui';
import '@cocsi-mg/eevee-design-tokens/tokens.css';
import '@cocsi-mg/eevee-platform-ui/styles.css';

<Surface aria-labelledby="module-title">
  <h1 id="module-title">My application</h1>
  <Panel title="Module" description="Application-owned content">
    <Button loading={pending} loadingLabel="Loading…" onClick={retry}>
      Try again
    </Button>
    {error && (
      <StatusMessage kind="error">Could not load the module.</StatusMessage>
    )}
  </Panel>
</Surface>;
```

Hosts select heading levels, accessible copy, permission policy, state transitions and whether/when to fetch. Loading/error examples and tests are synthetic; they are not evidence of an active execution integration. Theme variables can be overridden on a scoped Surface; fonts and app-wide identity remain with the host. Import both CSS files once in an appropriate application entry. In Next, place global styles at the app layout boundary according to the existing application convention. No theme is applied outside the opt-in subtree.

`@cocsi-mg/eevee-design-tokens` (`^0.2.0`) is a peer dependency: the components only reference its `--platform-*` custom properties, so the host imports `tokens.css` once.

For local file links in Vite, use `resolve.dedupe: ['react', 'react-dom']` so the shared package resolves the consumer's React (including `react/jsx-runtime`, which the compiled components import). This is implemented in ESPEON; the consumer build test asserts a single React source root. Keep React a peer if publishing/repackaging later.

## Package structure

```
src/
  components/
    Surface.tsx        themed <section> root
    Panel.tsx          titled <article> with useId-based aria names
    Button.tsx         native <button> with variant/loading states
    StatusMessage.tsx  role=status / role=alert live region
  utils/
    classNames.ts      joins optional class names
  index.ts             public barrel ('use client' entry)
  styles.css           component styles, one commented section per component
scripts/
  clean.mjs            removes dist/
  copy-css.mjs         copies src/styles.css to dist/styles.css
test/                  node:test suites, all run against the built dist/
dist/                  build output (published; not committed)
```

Sources are TypeScript/TSX compiled by `tsc` (`jsx: react-jsx`, NodeNext ESM with explicit `.js` relative imports), so `dist/` works unbundled in Node ESM, Vite and Next. Declarations (`.d.ts`) are generated from the sources; nothing is hand-maintained. The `exports` map exposes `.` (types + ESM) and `./styles.css`.

All style selectors are scoped with `:where([data-platform-theme])`, which adds no specificity, so host styles can override them with a single class.

## Development and validation

From this package directory (build `../design-tokens` first, since tests read its built `tokens.css` through the `file:` dev dependency):

```
npm ci
npm run build          # clean, tsc -> dist/, copy styles.css
npm test               # unit/contract checks on dist/
npm run test:browser   # Playwright checks on dist/
npm run lint           # eslint (typescript-eslint type-checked + react-hooks)
npm run typecheck      # tsc --noEmit
npm run format         # prettier, using ../.prettierrc
```

`prepublishOnly` runs `npm run build && npm test`. The published tarball contains only `dist/` and this README (`npm pack --dry-run` lists it).

Install via the approved official npm registry. Both sibling app frontends must already have their lockfile dependencies installed for the compatibility matrix. Browser tests use an already installed Chrome, defaulting to the existing Windows installation; set PLATFORM_UI_CHROME for another installed executable. They never download a browser or use an existing browser/session.

- Five unit/contract checks: actual React 18/19 SSR semantics, strict public declaration typechecks against each consumer's React types, scoped styles/client boundary and dependency-free compiled imports.
- Three browser checks: both runtimes exercise Enter/Space, disabled/loading tab exclusion, visible focus and error/loading/success live feedback; the actual ESPEON adapter builds with its Vite config (aliased to this repository's built `dist/`), a single React runtime and shared components.
- Axe scans selected WCAG 2 A/AA, 2.1 AA and 2.2 AA rules on synthetic fixtures. Zero violations in the tested states is not a complete accessibility-conformance audit or screen-reader test.
- All fixtures use ephemeral loopback servers and block requests outside their fixture origin. They open no application backend, account database, worker or cluster, and load no app .env. Builds use write:false and an empty temporary envDir.

ESPEON now uses Surface/Panel/StatusMessage for its protected platform page, retaining only host copy and layout CSS. React 19 compatibility is checked with the actual EEVEE React/types and browser runtime, but EEVEE page adoption and a Next application build with this new dependency remain future integration work. The SQL execution-mode choice, trusted production permission authority and activation remain pending.
