import { execSync } from 'child_process';
import pg from 'pg';

/** How many test files may run at once; each needs its own database. */
export const WORKERS = 4;

/** Makes empty databases mevent_test_1..4 with the tables of schema.ts. Nothing else is touched. */
export default async function setup() {
  const exported = execSync('npx drizzle-kit export --config src/db/drizzle.config.ts --sql', {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, SQL_HOST: 'x', SQL_DB_NAME: 'x', SQL_ADMIN_USER: 'x', SQL_ADMIN_PASSWORD: 'x' },
  });
  const tables = exported.slice(exported.indexOf('CREATE TABLE'));
  const connection = { host: process.env.SQL_HOST || 'localhost', user: process.env.SQL_USER || 'postgres', password: process.env.SQL_PASSWORD || 'postgres' };
  const main = new pg.Client({ ...connection, database: 'postgres' });
  await main.connect().catch(err => { throw new Error(`The tests need a PostgreSQL server (SQL_HOST, SQL_USER, SQL_PASSWORD, PGPORT): ${err.message}`); });
  for (let i = 1; i <= WORKERS; i++) {
    await main.query(`DROP DATABASE IF EXISTS mevent_test_${i}`);
    await main.query(`CREATE DATABASE mevent_test_${i}`);
    const db = new pg.Client({ ...connection, database: `mevent_test_${i}` });
    await db.connect();
    await db.query(tables);
    await db.end();
  }
  await main.end();
}
