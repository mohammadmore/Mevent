import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/**
 * Applies the SQL files in ./drizzle. Uses the admin credentials when they are
 * configured, and then grants the application user access to what was created.
 * The first migration is idempotent, so it is safe on a database that was
 * created before migrations existed.
 */
export async function runMigrations(): Promise<void> {
  const adminUser = process.env.SQL_ADMIN_USER;
  const appUser = process.env.SQL_USER;

  const client = new pg.Client({
    host: process.env.SQL_HOST,
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : undefined,
    user: adminUser || appUser,
    password: adminUser ? process.env.SQL_ADMIN_PASSWORD : process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    connectionTimeoutMillis: 5000,
  });

  await client.connect();
  try {
    // Only one instance may migrate at a time (the lock ends with the session).
    await client.query("SELECT pg_advisory_lock(hashtext('mevent_migrations'))");
    await migrate(drizzle(client), {
      migrationsFolder: path.join(process.cwd(), 'drizzle'),
      migrationsSchema: 'public',
      migrationsTable: '__drizzle_migrations',
    });
    if (adminUser && appUser && adminUser !== appUser) {
      const role = client.escapeIdentifier(appUser);
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`);
      await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    }
  } finally {
    await client.end();
  }
}
