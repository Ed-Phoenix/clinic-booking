import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from '../src/db/create-db';
import { ensureDemoStaff, hasDemoData, seedDemoData } from '../src/db/seed';
import { scriptDatabaseUrl } from './env';

/*
 * Database tasks run from the command line:
 *
 *   tsx scripts/db-tasks.ts migrate          apply pending migrations
 *   tsx scripts/db-tasks.ts seed             replace all data with the demo data
 *   tsx scripts/db-tasks.ts seed --if-empty  seed only a database without data
 *   tsx scripts/db-tasks.ts predeploy        migrate + seed if empty, only on
 *                                            Vercel production builds
 *
 * Seeding also creates (or resets) the public demo account of the panel.
 */

const [task, flag] = process.argv.slice(2);

async function main(): Promise<void> {
  if (task === 'predeploy' && process.env.VERCEL_ENV !== 'production') {
    // Preview deployments share the production database: they must never
    // change its schema. Local and CI builds have no database at all.
    console.log('predeploy: not a Vercel production build, skipping migrations.');
    return;
  }

  const { db, pool } = createDb(scriptDatabaseUrl(), 1);
  try {
    if (task === 'migrate' || task === 'predeploy') {
      await migrate(db, { migrationsFolder: './drizzle' });
      console.log('Migrations applied.');
    }
    if (task === 'seed' || task === 'predeploy') {
      const onlyIfEmpty = task === 'predeploy' || flag === '--if-empty';
      if (onlyIfEmpty && (await hasDemoData(db))) {
        console.log('Seed skipped: the database already has data.');
      } else {
        await seedDemoData(db);
        console.log('Demo data seeded.');
      }
      await ensureDemoStaff(db);
      console.log('Demo staff account ready.');
    }
    if (!['migrate', 'seed', 'predeploy'].includes(task ?? '')) {
      throw new Error(`Unknown task "${task}". Use migrate, seed or predeploy.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
