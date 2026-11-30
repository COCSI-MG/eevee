/**
 * Framework-independent foundation palette. This object is the single source
 * of truth: the build generates `tokens.css` (one `--platform-*` custom
 * property per entry) from it, so consumers opt into the scoped CSS surface.
 */
export const designTokens = Object.freeze({
  colorSurface: '#ffffff',
  colorText: '#172033',
  colorMuted: '#526078',
  colorBorder: '#cbd5e1',
  colorAccent: '#1d4ed8',
  colorOnAccent: '#ffffff',
  colorDisabledSurface: '#f1f5f9',
  colorError: '#991b1b',
  colorSuccess: '#166534',
  colorFocus: '#2563eb',
  radius: '0.5rem',
  spaceUnit: '0.25rem',
} as const);

export type DesignTokens = typeof designTokens;

export type DesignTokenName = keyof DesignTokens;
