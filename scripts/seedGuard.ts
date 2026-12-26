import 'dotenv/config';

// Imported first by the seed scripts: sample data belongs in a development database only.
const target = `${process.env.SQL_DB_NAME || '?'} on ${process.env.SQL_HOST || '?'}`;
if (process.env.NODE_ENV === 'production' || !process.argv.includes('--yes')) {
  console.error(process.env.NODE_ENV === 'production'
    ? 'Refusing to add sample data: NODE_ENV is "production".'
    : `This adds sample data to the database ${target}.\nRun the same command again with --yes if that is what you want.`);
  process.exit(1);
}
