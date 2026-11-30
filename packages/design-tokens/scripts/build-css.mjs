// Runs after `tsc`: generates dist/tokens.css from the compiled token object.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { designTokens } from '../dist/index.js';
import { renderTokensCss } from './css-variables.mjs';

const outputFile = fileURLToPath(
  new URL('../dist/tokens.css', import.meta.url),
);

writeFileSync(outputFile, renderTokensCss(designTokens));
