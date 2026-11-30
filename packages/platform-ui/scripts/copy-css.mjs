// Runs after `tsc`: ships the stylesheet next to the compiled entry.
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../src/styles.css', import.meta.url));
const destination = fileURLToPath(
  new URL('../dist/styles.css', import.meta.url),
);

copyFileSync(source, destination);
