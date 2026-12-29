// Writes dist/tables.sql: the first database tables, from src/db/schema.ts. The server loads it by
// itself when it starts on an empty database.
import fs from 'fs';
import { execSync } from 'child_process';

const exported = execSync('npx drizzle-kit export --config src/db/drizzle.config.ts --sql', {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  env: { ...process.env, SQL_HOST: 'x', SQL_DB_NAME: 'x', SQL_ADMIN_USER: 'x', SQL_ADMIN_PASSWORD: 'x' },
});
// The export tool prints a few notices on the same output; only SQL lines are kept.
const lines = exported.split('\n').filter(line => !line.includes('statement-breakpoint') && /^(CREATE|ALTER|DROP|INSERT|\s|\)|--|$)/.test(line));
if (!lines.some(l => l.startsWith('CREATE TABLE'))) throw new Error('The schema export contained no tables.');
// Without the schema name, the tables go where the database user may create them.
fs.writeFileSync('dist/tables.sql', lines.join('\n').replaceAll('"public".', '').replace(/\n{3,}/g, '\n\n').trim() + '\n');
