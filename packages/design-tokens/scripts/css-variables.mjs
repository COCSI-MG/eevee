/** Selector that scopes every token to an opt-in theme subtree. */
export const themeSelector = '[data-platform-theme="foundation"]';

/** Maps a token key such as `colorOnAccent` to `--platform-color-on-accent`. */
export function toCssVariableName(tokenName) {
  const kebabCaseName = tokenName.replace(
    /[A-Z]/g,
    (uppercaseLetter) => `-${uppercaseLetter.toLowerCase()}`,
  );
  return `--platform-${kebabCaseName}`;
}

/** Renders the scoped stylesheet for a design token object. */
export function renderTokensCss(tokens) {
  const declarations = Object.entries(tokens).map(
    ([tokenName, value]) => `  ${toCssVariableName(tokenName)}: ${value};`,
  );
  return [
    '/* Opt-in subtree only. No reset, global palette, font, utility or component rules. */',
    '/* Generated from src/tokens.ts by scripts/build-css.mjs; do not edit by hand. */',
    `${themeSelector} {`,
    ...declarations,
    '}',
    '',
  ].join('\n');
}
