import { defineConfig } from 'drizzle-kit';
import { scriptDatabaseUrl } from './scripts/env';

/*
 * Drizzle Kit compares `schema.ts` with the last snapshot in `drizzle/` and
 * writes the SQL migration that gets from one to the other.
 * `npm run db:generate` creates a migration; `npm run db:migrate` applies them.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: { url: scriptDatabaseUrl() },
});
