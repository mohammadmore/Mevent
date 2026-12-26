import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

// `drizzle-kit generate` only needs the schema; credentials are used by
// commands that connect to the database (studio, check, ...).
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: process.env.SQL_HOST || 'localhost',
    user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || 'postgres',
    password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '',
    database: process.env.SQL_DB_NAME || 'postgres',
    ssl: false,
  },
});
