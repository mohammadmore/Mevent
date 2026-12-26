import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { createPool, db, dbReady } from '../src/db/index.ts';
import { credentials, users } from '../src/db/schema.ts';
import { normalizeIdentifier } from '../src/lib/identifiers.ts';
import { normalizeIranMobile } from '../src/lib/phone.ts';

// Makes an existing account an admin: npm run make-admin -- <mobile number, e-mail or username>
async function main() {
  await dbReady;
  const input = process.argv[2] ?? '';
  const phone = normalizeIranMobile(input);
  const identifier = phone ? null : normalizeIdentifier(input);
  if (!phone && !identifier) throw new Error('Usage: npm run make-admin -- <mobile number, e-mail or username>');
  const [user] = phone
    ? await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.phone, phone))
    : await db.select({ id: users.id, name: users.name }).from(credentials).innerJoin(users, eq(credentials.userId, users.id)).where(eq(credentials.identifier, identifier!));
  if (!user) throw new Error('No account signs in with that. Make the account on the site first.');
  await db.update(users).set({ role: 'ADMIN', organizerStatus: 'APPROVED' }).where(eq(users.id, user.id));
  console.log(`Done: "${user.name}" (user ${user.id}) is now an admin.`);
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}).finally(() => createPool().end());
