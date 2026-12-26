import crypto from 'crypto';
import { and, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  companionMessages, companionPosts, companionRequests, coupons, credentials, events, friendships, hubMembers, hubs, interactions, notifications,
  orders, otpCodes, pointTransactions, pushSubscriptions, refunds, sessions, smsMessages, supportTickets, ticketTransfers, tickets, trips,
  userBlocks, users, waitlistEntries,
} from '../db/schema.ts';
import { documentsIn, removeDocuments } from './uploads.ts';
import { DELETED_PREFIX } from './accounts.ts';

/**
 * Removes a person's data. The user row itself stays, without a name or contact details, because
 * orders, tickets and past events refer to it.
 *
 * Money comes first: nothing is deleted while the person holds valid tickets, waits for a refund, or
 * runs events. Returns the reason (for the user) when the account cannot be deleted yet.
 */
export async function deleteAccount(userId: number): Promise<{ error: string } | { freedEvents: number[] }> {
  const upcoming = sql`(${events.startTime} IS NULL OR coalesce(${events.endTime}, ${events.startTime}) >= ${new Date().toISOString()}::timestamp)`;
  const result = await db.transaction(async (tx) => {
    const [me] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
    if (me.role === 'ADMIN') {
      const [{ others }] = await tx.select({ others: sql<number>`count(*)::int` }).from(users)
        .where(and(eq(users.role, 'ADMIN'), isNull(users.blockedAt), sql`${users.id} <> ${userId}`));
      if (Number(others) === 0) return { error: 'شما تنها مدیر سایت هستید. ابتدا مدیر دیگری تعیین کنید.' };
    }
    const [running] = await tx.select({ id: events.id }).from(events)
      .where(and(eq(events.organizerId, userId), eq(events.status, 'PUBLISHED'), upcoming)).limit(1);
    if (running) return { error: 'رویداد منتشرشده‌ای دارید که هنوز برگزار نشده است. اگر کسی ثبت‌نام کرده آن را لغو کنید، وگرنه پیش‌نویس کنید.' };
    const [sold] = await tx.select({ id: orders.id }).from(orders).innerJoin(events, eq(orders.eventId, events.id))
      .where(and(eq(events.organizerId, userId), gt(orders.amount, 0), sql`${orders.paidAt} IS NOT NULL`)).limit(1);
    if (sold) return { error: 'برای رویدادهای شما بلیت فروخته شده است و حذف حساب باید با پشتیبانی هماهنگ شود.' };
    const [holding] = await tx.select({ id: tickets.id }).from(tickets).innerJoin(events, eq(tickets.eventId, events.id))
      .where(and(eq(tickets.userId, userId), inArray(tickets.status, ['ACTIVE', 'PENDING_PAYMENT']), eq(events.status, 'PUBLISHED'), upcoming)).limit(1);
    if (holding) return { error: 'بلیت معتبر یا پرداخت نیمه‌کاره دارید. ابتدا بلیت‌ها را از بخش «بلیت‌های من» لغو یا منتقل کنید تا پولتان از بین نرود.' };
    const [checking] = await tx.select({ id: orders.id }).from(orders)
      .where(and(eq(orders.userId, userId), sql`(${orders.status} = 'VERIFYING' OR (${orders.status} = 'PENDING' AND ${orders.authority} IS NOT NULL))`)).limit(1);
    if (checking) return { error: 'پرداختی دارید که درگاه هنوز نتیجه‌ی آن را اعلام نکرده است. چند دقیقه دیگر دوباره تلاش کنید.' };
    const [owed] = await tx.select({ id: refunds.id }).from(refunds).where(and(eq(refunds.userId, userId), eq(refunds.status, 'REQUESTED'))).limit(1);
    if (owed) return { error: 'بازپرداختی در انتظار دارید. پس از واریز آن می‌توانید حساب را حذف کنید.' };

    // Seats this person was holding, or waiting for, on events still to come.
    const freed = await tx.selectDistinct({ id: interactions.eventId }).from(interactions).innerJoin(events, eq(interactions.eventId, events.id))
      .where(and(eq(interactions.userId, userId), eq(interactions.type, 'RSVP'), upcoming));
    const waiting = await tx.selectDistinct({ id: waitlistEntries.eventId }).from(waitlistEntries)
      .where(and(eq(waitlistEntries.userId, userId), eq(waitlistEntries.status, 'OFFERED')));

    const joined = tx.select({ id: hubMembers.hubId }).from(hubMembers).where(eq(hubMembers.userId, userId));
    await tx.update(hubs).set({ followersCount: sql`greatest(0, ${hubs.followersCount} - 1)` }).where(inArray(hubs.id, joined));
    await tx.delete(hubMembers).where(eq(hubMembers.userId, userId));
    await tx.delete(interactions).where(eq(interactions.userId, userId));
    await tx.delete(waitlistEntries).where(eq(waitlistEntries.userId, userId));
    await tx.delete(trips).where(eq(trips.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    await tx.delete(pointTransactions).where(eq(pointTransactions.userId, userId));
    await tx.delete(supportTickets).where(eq(supportTickets.userId, userId));
    await tx.delete(friendships).where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)));
    await tx.delete(userBlocks).where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
    await tx.delete(companionMessages).where(eq(companionMessages.authorId, userId));
    await tx.delete(companionRequests).where(eq(companionRequests.fromUserId, userId));
    await tx.delete(companionPosts).where(eq(companionPosts.userId, userId));
    await tx.delete(credentials).where(eq(credentials.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(smsMessages).where(me.phone ? or(eq(smsMessages.userId, userId), eq(smsMessages.phone, me.phone)) : eq(smsMessages.userId, userId));
    if (me.phone) {
      await tx.delete(otpCodes).where(eq(otpCodes.phone, me.phone));
      await tx.update(ticketTransfers).set({ status: 'EXPIRED' }).where(and(eq(ticketTransfers.toPhone, me.phone), eq(ticketTransfers.status, 'PENDING')));
      await tx.update(ticketTransfers).set({ toPhone: '' }).where(eq(ticketTransfers.toPhone, me.phone));
    }
    await tx.update(ticketTransfers).set({ status: 'CANCELLED' }).where(and(eq(ticketTransfers.fromUserId, userId), eq(ticketTransfers.status, 'PENDING')));
    await tx.update(coupons).set({ active: false }).where(eq(coupons.organizerId, userId));
    await tx.execute(sql`UPDATE events SET co_organizer_ids = (
        SELECT coalesce(jsonb_agg(v), '[]'::jsonb) FROM jsonb_array_elements(co_organizer_ids) v WHERE v <> to_jsonb(${userId}::int)
      ) WHERE jsonb_typeof(co_organizer_ids) = 'array' AND co_organizer_ids @> ${JSON.stringify([userId])}::jsonb`);
    await tx.update(users).set({
      uid: `${DELETED_PREFIX}${crypto.randomUUID()}`, name: 'کاربر حذف‌شده', email: null, phone: null, role: 'USER', preferences: [], points: 0,
      lat: null, lng: null, website: null, instagram: null, telegram: null, twitter: null, coverImage: null, bio: null, advancedDetails: {},
      inviteCode: null, referredById: null, organizerStatus: 'NONE', organizerRequestNote: null,
      kycStatus: 'NONE', kycType: null, kycData: null, kycNote: null, kycSubmittedAt: null, kycReviewedAt: null, kycReviewedById: null,
    }).where(eq(users.id, userId));
    const documents = documentsIn(me.kycData);
    return { freedEvents: [...new Set([...freed, ...waiting].map(r => r.id))], documents };
  });
  if ('error' in result) return { error: result.error! };
  await removeDocuments(userId, [], result.documents);
  return { freedEvents: result.freedEvents };
}
