import fs from 'fs';
import path from 'path';
import type pg from 'pg';

/** The first tables as SQL, made by "npm run build" from schema.ts. */
const TABLES_FILE = path.join(process.cwd(), 'dist', 'tables.sql');

/** On an empty database, creates the first tables. Newer columns and tables are added after this. */
export async function createInitialTables(pool: pg.Pool, file = TABLES_FILE) {
  // Reads the catalog itself: to_regclass() may answer from memory, from before the lock below.
  const exists = async (q: pg.Pool | pg.PoolClient) => Boolean((await q.query(
    "SELECT 1 FROM pg_class WHERE relname = 'users' AND relkind = 'r' AND relnamespace::regnamespace::text = ANY (SELECT quote_ident(s) FROM unnest(current_schemas(false)) s)",
  )).rowCount);
  if (await exists(pool) || !fs.existsSync(file)) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Hosts may start several copies of the program at once: only one makes the tables.
    await client.query('SELECT pg_advisory_xact_lock(7402311)');
    if (!(await exists(client))) await client.query(fs.readFileSync(file, 'utf8'));
    await client.query('COMMIT');
    console.log('The database was empty: its tables are created.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
