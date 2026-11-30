import { extname, join } from 'node:path';
import { DataSource } from 'typeorm';
import { migrationConnection } from './scripts/migration-config';
// Explicit runtime-only entry point: reads mounted environment, never a local .env.
const extension = extname(__filename) === '.ts' ? 'ts' : 'js';
const glob = (value: string) =>
  join(__dirname, 'src', value).replace(/\\/g, '/');
export const RuntimeDataSource = new DataSource({
  ...migrationConnection(
    process.env as Record<string, string>,
    'runtime environment',
  ),
  entities: [glob(`**/*.entity.${extension}`)],
  migrations: [glob(`migrations/*.${extension}`)],
  synchronize: false,
  migrationsRun: false,
  dropSchema: false,
  migrationsTransactionMode: 'all',
});
