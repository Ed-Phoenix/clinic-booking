import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

/**
 * Creates a connection pool and a typed Drizzle client on top of it.
 * Shared by the app (`client.ts`) and the command-line scripts, which read
 * the connection string from different places.
 */
export function createDb(connectionString: string, maxConnections = 5) {
  const pool = new Pool({ connectionString, max: maxConnections });
  const db = drizzle({ client: pool, schema, casing: 'snake_case' });
  return { db, pool };
}

export type Db = ReturnType<typeof createDb>['db'];
