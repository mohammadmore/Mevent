import { Router, type Request } from 'express';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { deleteHub, listEvents, presentEvents, setChainEvents, upcoming } from '../../src/db/events.ts';
import { chains, events, flows, hubFollows, hubs, places, vibes } from '../../src/db/schema.ts';
import { notify } from '../../src/db/notifications.ts';
import { config } from '../config.ts';
import { audit } from '../lib/audit.ts';
import { readSettings } from '../lib/settings.ts';
import { invalidateEvents } from '../lib/cache.ts';
import { HttpError, route } from '../lib/errors.ts';
import { distanceKm } from '../../src/db/geo.ts';
import {
  chainInput, chainPatch, flowInput, flowPatch, hubInput, idParam, placeInput, placePatch, requireChanges, hubPatch,
  vibeInput, vibePatch,
} from '../lib/validation.ts';
import { assertOwner, currentUser, isAdmin, requireAuth, requireRole } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

// Places, chains, vibes, flows, hubs and the public settings.
export const catalogRouter = Router();
const writeLimiter = createRateLimiter(60);
const canPublish = [requireRole('ORGANIZER'), writeLimiter];
const adminOnly = [requireRole('ADMIN'), writeLimiter];

const found = <T>(row: T | undefined, message: string): T => {
  if (!row) throw new HttpError(404, message);
  return row;
};
const NEARBY_KM = 50;

/** New places, vibes and flows from organizers wait for an admin, unless the setting is off. */
async function authorship(req: Request) {
  const createdBy = currentUser(req).id;
  const waits = !isAdmin(req) && (await readSettings()).require_approval;
  return waits ? { createdBy, status: 'DRAFT' } : { createdBy };
}

/** After an admin's edit: tells the author when their entry has just been published. */
async function announce(req: Request, before: { status: string; createdBy: number | null } | undefined, status: string, name: string) {
  if (before?.createdBy && before.createdBy !== currentUser(req).id && before.status !== 'PUBLISHED' && status === 'PUBLISHED') {
    await notify(db, [before.createdBy], { title: 'تایید شد', body: `«${name}» که ثبت کرده بودید منتشر شد.` });
  }
}

catalogRouter.get('/settings', route(async (_req, res) => {
  res.json({ data: { ...await readSettings(), payments_enabled: config.paymentMode === 'mock' } });
}));

// --- Places ---
async function visiblePlace(id: number, admin: boolean) {
  const [place] = await db.select().from(places)
    .where(and(eq(places.id, id), admin ? undefined : eq(places.status, 'PUBLISHED')));
  return found(place, 'پاتوق یافت نشد.');
}

catalogRouter.get('/places', route(async (_req, res) => {
  res.json(await db.select().from(places).where(eq(places.status, 'PUBLISHED')).orderBy(asc(places.id)));
}));

catalogRouter.get('/places/:id', route(async (req, res) => {
  const place = await visiblePlace(idParam(req), isAdmin(req));
  const hosted = await db.select().from(events).where(and(upcoming(), eq(events.placeId, place.id))).orderBy(events.startTime);
  res.json({ ...place, events: await presentEvents(hosted) });
}));

catalogRouter.get('/places/:id/nearby-places', route(async (req, res) => {
  const place = await visiblePlace(idParam(req), isAdmin(req));
  if (place.lat === null || place.lng === null) return res.json([]);
  const distance = distanceKm(places.lat, places.lng, place.lat, place.lng);
  const rows = await db.select({ place: places, distance }).from(places)
    .where(and(eq(places.status, 'PUBLISHED'), ne(places.id, place.id), sql`${distance} <= ${NEARBY_KM}`))
    .orderBy(distance).limit(5);
  res.json(rows.map((r) => ({ ...r.place, _dist: r.distance })));
}));

catalogRouter.get('/places/:id/nearby-events', route(async (req, res) => {
  const place = await visiblePlace(idParam(req), isAdmin(req));
  if (place.lat === null || place.lng === null) return res.json([]);
  const distance = distanceKm(events.lat, events.lng, place.lat, place.lng);
  const rows = await db.select({ event: events, distance }).from(events)
    .where(and(upcoming(), sql`${events.placeId} IS DISTINCT FROM ${place.id}`, sql`${distance} <= ${NEARBY_KM}`))
    .orderBy(distance).limit(5);
  const presented = await presentEvents(rows.map((r) => r.event));
  res.json(presented.map((e, i) => ({ ...e, _dist: rows[i].distance })));
}));

catalogRouter.post('/places', ...canPublish, route(async (req, res) => {
  const [created] = await db.insert(places).values({ ...placeInput.parse(req.body), ...await authorship(req) }).returning();
  res.status(201).json(created);
}));

// Places have no owner, so only an admin can change one.
catalogRouter.put('/places/:id', ...adminOnly, route(async (req, res) => {
  const patch = requireChanges(placePatch.parse(req.body));
  const [before] = await db.select().from(places).where(eq(places.id, idParam(req)));
  const [updated] = await db.update(places).set(patch).where(eq(places.id, idParam(req))).returning();
  await announce(req, before, found(updated, 'پاتوق یافت نشد.').status, updated.name);
  res.json(updated);
}));

// --- Chains (festivals and series) ---
catalogRouter.get('/chains', route(async (_req, res) => {
  res.json(await db.select().from(chains).where(eq(chains.status, 'PUBLISHED')).orderBy(asc(chains.id)));
}));

catalogRouter.get('/chains/:id', route(async (req, res) => {
  const [row] = await db.select().from(chains).where(eq(chains.id, idParam(req)));
  const chain = found(row, 'زنجیره یافت نشد.');
  if (chain.status !== 'PUBLISHED' && !(req.user && (req.user.id === chain.organizerId || isAdmin(req)))) {
    throw new HttpError(404, 'زنجیره یافت نشد.');
  }
  const members = await db.select().from(events)
    .where(and(eq(events.chainId, chain.id), eq(events.status, 'PUBLISHED'))).orderBy(events.startTime);
  res.json({ ...chain, events: await presentEvents(members) });
}));

catalogRouter.post('/chains', ...canPublish, route(async (req, res) => {
  const { eventIds, ...input } = chainInput.parse(req.body);
  const [chain] = await db.insert(chains).values({ ...input, organizerId: currentUser(req).id }).returning();
  if (eventIds?.length) await setChainEvents(chain, eventIds);
  invalidateEvents();
  res.status(201).json(chain);
}));

catalogRouter.put('/chains/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const [row] = await db.select().from(chains).where(eq(chains.id, idParam(req)));
  const chain = found(row, 'زنجیره یافت نشد.');
  assertOwner(req, chain.organizerId);
  const { eventIds, ...patch } = requireChanges(chainPatch.parse(req.body));
  const changesColumns = Object.values(patch).some((v) => v !== undefined);
  const [updated] = changesColumns
    ? await db.update(chains).set(patch).where(eq(chains.id, chain.id)).returning()
    : [chain];
  if (eventIds) await setChainEvents(chain, eventIds);
  invalidateEvents();
  res.json(updated);
}));

// --- Vibes ---
/** The map circle is drawn around the middle of the path. */
function withCenter<T extends { polygon?: { lat: number; lng: number }[] }>(input: T) {
  if (!input.polygon) return input;
  const n = input.polygon.length;
  const mean = (key: 'lat' | 'lng') => (n ? input.polygon!.reduce((sum, p) => sum + p[key], 0) / n : null);
  return { ...input, centerLat: mean('lat'), centerLng: mean('lng') };
}

catalogRouter.get('/vibes', route(async (_req, res) => {
  res.json(await db.select().from(vibes).where(eq(vibes.status, 'PUBLISHED')).orderBy(asc(vibes.id)));
}));

catalogRouter.get('/vibes/:id', route(async (req, res) => {
  const [vibe] = await db.select().from(vibes)
    .where(and(eq(vibes.id, idParam(req)), isAdmin(req) ? undefined : eq(vibes.status, 'PUBLISHED')));
  res.json(found(vibe, 'حال و هوا یافت نشد.'));
}));

catalogRouter.post('/vibes', ...canPublish, route(async (req, res) => {
  const [created] = await db.insert(vibes).values({ ...withCenter(vibeInput.parse(req.body)), ...await authorship(req) }).returning();
  res.status(201).json(created);
}));

catalogRouter.put('/vibes/:id', ...adminOnly, route(async (req, res) => {
  const patch = withCenter(requireChanges(vibePatch.parse(req.body)));
  const [before] = await db.select().from(vibes).where(eq(vibes.id, idParam(req)));
  const [updated] = await db.update(vibes).set(patch).where(eq(vibes.id, idParam(req))).returning();
  await announce(req, before, found(updated, 'حال و هوا یافت نشد.').status, updated.title);
  res.json(updated);
}));

// --- Flows ---
catalogRouter.get('/flows', route(async (_req, res) => {
  res.json(await db.select().from(flows).where(eq(flows.status, 'PUBLISHED')).orderBy(asc(flows.id)));
}));

catalogRouter.post('/flows', ...canPublish, route(async (req, res) => {
  const [created] = await db.insert(flows).values({ ...flowInput.parse(req.body), ...await authorship(req) }).returning();
  res.status(201).json(created);
}));

catalogRouter.put('/flows/:id', ...adminOnly, route(async (req, res) => {
  const patch = requireChanges(flowPatch.parse(req.body));
  const [before] = await db.select().from(flows).where(eq(flows.id, idParam(req)));
  const [updated] = await db.update(flows).set(patch).where(eq(flows.id, idParam(req))).returning();
  await announce(req, before, found(updated, 'جریان یافت نشد.').status, updated.title);
  res.json(updated);
}));

// --- Hubs ---
catalogRouter.get('/hubs', route(async (req, res) => {
  const [list, follows] = await Promise.all([
    db.select().from(hubs).orderBy(asc(hubs.id)),
    req.user ? db.select({ id: hubFollows.hubId }).from(hubFollows).where(eq(hubFollows.userId, req.user.id)) : [],
  ]);
  const followed = new Set(follows.map((f) => f.id));
  res.json({ data: list.map((hub) => ({ ...hub, isFollowing: followed.has(hub.id) })) });
}));

// Toggles following and keeps the counter in step with the follows table.
catalogRouter.post('/hubs/:id/follow', requireAuth, writeLimiter, route(async (req, res) => {
  const hubId = idParam(req);
  const userId = currentUser(req).id;
  const data = await db.transaction(async (tx) => {
    const [hub] = await tx.select({ id: hubs.id }).from(hubs).where(eq(hubs.id, hubId)).for('update');
    found(hub, 'جامعه یافت نشد.');
    const removed = await tx.delete(hubFollows)
      .where(and(eq(hubFollows.hubId, hubId), eq(hubFollows.userId, userId))).returning();
    if (!removed.length) await tx.insert(hubFollows).values({ hubId, userId });
    const [updated] = await tx.update(hubs).set({ followersCount: sql`${hubs.followersCount} + ${removed.length ? -1 : 1}` })
      .where(eq(hubs.id, hubId)).returning({ followersCount: hubs.followersCount });
    return { isFollowing: !removed.length, followersCount: updated.followersCount };
  });
  res.json({ data });
}));

catalogRouter.get('/hubs/:id/events', route(async (req, res) => {
  res.json({ data: await presentEvents(await listEvents({ hubId: idParam(req) })) });
}));

async function ownHub(req: Request) {
  const [hub] = await db.select().from(hubs).where(eq(hubs.id, idParam(req)));
  assertOwner(req, found(hub, 'جامعه یافت نشد.').ownerId);
  return hub;
}
catalogRouter.put('/hubs/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const hub = await ownHub(req);
  const [data] = await db.update(hubs).set(requireChanges(hubPatch.parse(req.body))).where(eq(hubs.id, hub.id)).returning();
  res.json({ data });
}));
catalogRouter.delete('/hubs/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const hub = await ownHub(req);
  await deleteHub(hub.id);
  if (hub.ownerId !== currentUser(req).id) await audit(req, 'hub.delete', hub.id, { name: hub.name });
  invalidateEvents();
  res.json({ success: true });
}));

catalogRouter.post('/hubs', requireAuth, writeLimiter, route(async (req, res) => {
  const [data] = await db.insert(hubs).values({ ...hubInput.parse(req.body), ownerId: currentUser(req).id }).returning();
  res.status(201).json({ data });
}));

// --- Deleting ---
catalogRouter.delete('/chains/:id', requireAuth, writeLimiter, route(async (req, res) => {
  const [chain] = await db.select().from(chains).where(eq(chains.id, idParam(req)));
  assertOwner(req, found(chain, 'زنجیره یافت نشد.').organizerId);
  await db.transaction(async (tx) => {
    await tx.update(events).set({ chainId: null }).where(eq(events.chainId, chain.id));
    await tx.delete(chains).where(eq(chains.id, chain.id));
  });
  if (chain.organizerId !== currentUser(req).id) await audit(req, 'chain.delete', chain.id, { name: chain.name });
  invalidateEvents();
  res.json({ success: true });
}));

catalogRouter.delete('/places/:id', ...adminOnly, route(async (req, res) => {
  const id = idParam(req);
  const [deleted] = await db.transaction(async (tx) => {
    await tx.update(events).set({ placeId: null }).where(eq(events.placeId, id));
    return tx.delete(places).where(eq(places.id, id)).returning();
  });
  await audit(req, 'place.delete', id, { name: found(deleted, 'پاتوق یافت نشد.').name });
  invalidateEvents();
  res.json({ success: true });
}));

for (const [path, table] of [['vibes', vibes], ['flows', flows]] as const) {
  catalogRouter.delete(`/${path}/:id`, ...adminOnly, route(async (req, res) => {
    const [deleted] = await db.delete(table).where(eq(table.id, idParam(req))).returning({ title: table.title });
    await audit(req, `${path}.delete`, idParam(req), { title: found(deleted, 'مورد یافت نشد.').title });
    res.json({ success: true });
  }));
}
