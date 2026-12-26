import { asc } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';

/** Seeded events need an owner: the first user, or a placeholder account on an empty database. */
export async function seedOwnerId(): Promise<number> {
  const [first] = await db.select({ id: users.id }).from(users).orderBy(asc(users.id)).limit(1);
  if (first) return first.id;
  const [created] = await db.insert(users)
    .values({ uid: 'seed-organizer', name: 'تیم Mevent', role: 'ORGANIZER' }).returning({ id: users.id });
  return created.id;
}
