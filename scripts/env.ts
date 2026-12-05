/*
 * Connection string for command-line tools (Drizzle Kit, migrations, seed).
 *
 * Locally the values come from `.env`; on Vercel they are already in the
 * environment. Tools prefer the unpooled (direct) connection: migrations run
 * statements that a connection pooler may not support.
 */
try {
  process.loadEnvFile();
} catch {
  // No .env file (CI, Vercel): use the environment as it is.
}

export function scriptDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env for local development.');
  }
  return url;
}
