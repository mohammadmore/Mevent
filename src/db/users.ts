import { and, eq, ne, sql } from 'drizzle-orm';
import { db, type DbExecutor } from './index.ts';
import { pointAwards, users } from './schema.ts';

export const findByUid = async (uid: string) => (await db.select().from(users).where(eq(users.uid, uid)).limit(1))[0];

/** Creates the user on first sign-in. Later sign-ins keep the name the user chose in their profile. */
export async function getOrCreateUser(uid: string, email: string | null, name: string, makeAdmin: boolean, referrerId?: number) {
  return db.transaction(async (tx) => {
    const [created] = await tx.insert(users)
      .values({ uid, email, name, role: makeAdmin ? 'ADMIN' : 'USER' })
      .onConflictDoNothing({ target: users.uid }).returning();
    if (!created) {
      const [user] = await tx.update(users)
        .set({ email, ...(makeAdmin ? { role: 'ADMIN' } : {}) }).where(eq(users.uid, uid)).returning();
      return user;
    }
    // The inviter is rewarded only when the account is created, so once per person.
    if (referrerId) {
      const [referrer] = await tx.update(users).set({ points: sql`${users.points} + ${POINTS.REFERRAL}` })
        .where(and(eq(users.id, referrerId), ne(users.id, created.id))).returning({ id: users.id });
      if (referrer) {
        await tx.insert(pointAwards).values({ userId: referrer.id, reason: 'REFERRAL', points: POINTS.REFERRAL });
      }
    }
    return created;
  });
}

export const POINTS = { REFERRAL: 50, RSVP: 50, SHARE: 50, BUY_FOR_FRIEND: 20, SAVE: 10, VIEW: 1 } as const;

/** Awards points once per user, event and reason. Returns the points that were added. */
export async function awardPoints(tx: DbExecutor, userId: number, eventId: number, reason: keyof typeof POINTS) {
  const points = POINTS[reason];
  const inserted = await tx.insert(pointAwards).values({ userId, eventId, reason, points })
    .onConflictDoNothing().returning({ id: pointAwards.id });
  if (!inserted.length) return 0;
  await tx.update(users).set({ points: sql`${users.points} + ${points}` }).where(eq(users.id, userId));
  return points;
}

/** Takes back the points of an action that was undone. */
export async function revokePoints(tx: DbExecutor, userId: number, eventId: number, reason: keyof typeof POINTS) {
  const [award] = await tx.delete(pointAwards)
    .where(and(eq(pointAwards.userId, userId), eq(pointAwards.eventId, eventId), eq(pointAwards.reason, reason)))
    .returning({ points: pointAwards.points });
  if (award) await tx.update(users).set({ points: sql`greatest(0, ${users.points} - ${award.points})` }).where(eq(users.id, userId));
}
