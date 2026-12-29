import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { registerAccount } from './credentials.ts';

/** The admin made by the setup page. Null when the username exists already (a database that was in use). */
export async function createFirstAdmin(input: { name: string; username: string; password: string }) {
  const created = await registerAccount({ method: 'username', identifier: input.username, name: input.name, password: input.password });
  if (!created) return null;
  await db.update(users).set({ role: 'ADMIN', organizerStatus: 'APPROVED' }).where(eq(users.id, created.user.id));
  return created.recoveryCode;
}
