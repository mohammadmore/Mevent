import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { credentials, users } from '../src/db/schema.ts';
import { normalizeIdentifier } from '../src/lib/identifiers.ts';

/** Makes the first admin when nobody signs in with Google: npm run make-admin -- <e-mail, phone or username> */
async function main() {
  const identifier = normalizeIdentifier(process.argv[2] ?? '');
  if (!identifier) throw new Error('Usage: npm run make-admin -- <e-mail, phone or username>');
  const [cred] = await db.select({ userId: credentials.userId }).from(credentials).where(eq(credentials.identifier, identifier));
  if (!cred) throw new Error('No account signs in with that. Make the account in the app first.');
  await db.update(users).set({ role: 'ADMIN' }).where(eq(users.id, cred.userId));
  console.log('Done. This account is now an admin.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}).finally(() => pool.end());
