import { relations } from 'drizzle-orm';
import { primaryKey, integer, pgTable, serial, text, timestamp, doublePrecision, jsonb, index, uniqueIndex, customType } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase UID, or "local:<uuid>" for an account made here
  name: text('name').notNull(),
  city: text('city').notNull().default('تهران'),
  email: text('email'),
  phone: text('phone'),
  role: text('role').default('USER').notNull(),
  preferences: jsonb('preferences').default([]).notNull(),
  points: integer('points').default(0).notNull(),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  website: text('website'),
  instagram: text('instagram'),
  telegram: text('telegram'),
  twitter: text('twitter'),
  coverImage: text('cover_image'),
  bio: text('bio'),
  organizerType: text('organizer_type').default('INDIVIDUAL'),
  /** Set when an admin blocked the account. */
  blockedAt: timestamp('blocked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Sign-in details of accounts that were made here instead of with Google.
 * Kept apart from `users`, whose rows are sent to the client.
 */
export const credentials = pgTable('credentials', {
  userId: integer('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  method: text('method').notNull(), // email | phone | username
  /** Normalised. The three kinds cannot collide: only an e-mail has '@' and only a phone starts with '+'. */
  identifier: text('identifier').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  recoveryHash: text('recovery_hash').notNull(),
  failedAttempts: integer('failed_attempts').default(0).notNull(),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const sessions = pgTable('sessions', {
  /** SHA-256 of the token, so the table alone is not enough to sign in. */
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  index('idx_sessions_user').on(t.userId),
]);

export const hubs = pgTable('hubs', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  ownerId: integer('owner_id').references(() => users.id).notNull(),
  type: text('type').notNull(),
  imageUrl: text('image_url'),
  followersCount: integer('followers_count').default(0).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const events = pgTable('events', {
  placeId: integer('place_id').references(() => places.id),
  chainId: integer('chain_id').references(() => chains.id),
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  startTime: timestamp('start_time', { withTimezone: true }),
  endTime: timestamp('end_time', { withTimezone: true }),
  address: text('address'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  fuzzyTime: text('fuzzy_time'),
  website: text('website'),
  instagram: text('instagram'),
  telegram: text('telegram'),
  twitter: text('twitter'),
  currency: text('currency').default('IRT'),
  cost: integer('cost').default(0).notNull(),
  capacity: integer('capacity').default(100).notNull(),
  tags: jsonb('tags').default([]).notNull(),
  hubIds: jsonb('hub_ids').default([]),
  galleryUrls: jsonb('gallery_urls').default([]),
  hubId: integer('hub_id').references(() => hubs.id),
  organizerId: integer('organizer_id').references(() => users.id).notNull(),
  coOrganizerIds: jsonb('co_organizer_ids').default([]),
  advancedDetails: jsonb('advanced_details').default({}),
  source: text('source').default('UGC').notNull(),
  status: text('status').default('PUBLISHED').notNull(),
  imageUrl: text('image_url'),
  ticketUrl: text('ticket_url'),
  bgIcon: text('bg_icon').default('Ticket'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  index('idx_events_start_status').on(t.startTime, t.status),
  index('idx_events_lat_lng').on(t.lat, t.lng),
  index('idx_events_organizer').on(t.organizerId),
]);

export const interactions = pgTable('interactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  eventId: integer('event_id').references(() => events.id).notNull(),
  type: text('type').notNull(),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  uniqueIndex('uq_interactions').on(t.userId, t.eventId, t.type),
  index('idx_interactions_user_type').on(t.userId, t.type),
  index('idx_interactions_event_type').on(t.eventId, t.type),
]);

export const tickets = pgTable('tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  eventId: integer('event_id').references(() => events.id).notNull(),
  /** PENDING, PAID, CANCELLED (nothing to return), REFUND_PENDING or REFUNDED. Only PAID is valid at the door. */
  paymentStatus: text('payment_status').default('PENDING').notNull(),
  paymentId: text('payment_id').unique(),
  amount: integer('amount').notNull(),
  checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  index('idx_tickets_event_id').on(t.eventId),
  index('idx_tickets_user_id').on(t.userId),
]);

// Ledger of awarded points. The unique index makes every award idempotent, so
// repeating an action (save/unsave, share, ...) cannot be used to farm points.
export const pointAwards = pgTable('point_awards', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: integer('event_id').references(() => events.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  points: integer('points').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  uniqueIndex('uq_point_awards').on(t.userId, t.eventId, t.reason),
]);

export const hubFollows = pgTable('hub_follows', {
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  hubId: integer('hub_id').references(() => hubs.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.hubId] }),
]);

export const usersRelations = relations(users, ({ many }) => ({
  hubs: many(hubs),
  events: many(events),
  interactions: many(interactions),
  tickets: many(tickets),
}));

export const hubsRelations = relations(hubs, ({ one, many }) => ({
  owner: one(users, {
    fields: [hubs.ownerId],
    references: [users.id],
  }),
  events: many(events),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  organizer: one(users, {
    fields: [events.organizerId],
    references: [users.id],
  }),
  hub: one(hubs, {
    fields: [events.hubId],
    references: [hubs.id],
  }),
  interactions: many(interactions),
  tickets: many(tickets),
}));

export const ticketsRelations = relations(tickets, ({ one }) => ({
  user: one(users, {
    fields: [tickets.userId],
    references: [users.id],
  }),
  event: one(events, {
    fields: [tickets.eventId],
    references: [events.id],
  }),
}));

export const interactionsRelations = relations(interactions, ({ one }) => ({
  user: one(users, {
    fields: [interactions.userId],
    references: [users.id],
  }),
  event: one(events, {
    fields: [interactions.eventId],
    references: [events.id],
  }),
}));

export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});


export const places = pgTable('places', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  type: text('type').default('CAFE').notNull(),
  workingHours: text('working_hours'),
  holidays: text('holidays'),
  address: text('address'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  amenities: jsonb('amenities').default([]),
  imageUrl: text('image_url'),
  galleryUrls: jsonb('gallery_urls').default([]),
  status: text('status').default('PUBLISHED').notNull(),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const chains = pgTable('chains', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  coverImage: text('cover_image'),
  organizerId: integer('organizer_id').references(() => users.id).notNull(),
  tags: jsonb('tags').default([]),
  status: text('status').default('PUBLISHED').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const flows = pgTable('flows', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  coverImage: text('cover_image'),
  activeFrom: timestamp('active_from', { withTimezone: true }),
  activeTo: timestamp('active_to', { withTimezone: true }),
  tags: jsonb('tags').default([]).notNull(),
  status: text('status').default('PUBLISHED').notNull(),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const movies = pgTable('movies', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  trailerUrl: text('trailer_url'),
  coverImage: text('cover_image'),
  durationMinutes: integer('duration_minutes'),
  tags: jsonb('tags').default([]),
  status: text('status').default('PUBLISHED').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const showtimes = pgTable('showtimes', {
  id: serial('id').primaryKey(),
  movieId: integer('movie_id').references(() => movies.id).notNull(),
  placeId: integer('place_id').references(() => places.id).notNull(),
  startTime: timestamp('start_time', { withTimezone: true }).notNull(),
  endTime: timestamp('end_time', { withTimezone: true }),
  price: integer('price').default(0).notNull(),
  capacity: integer('capacity'),
  ticketsSold: integer('tickets_sold').default(0),
});

export const vibes = pgTable('vibes', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  city: text('city').notNull().default('تهران'),
  description: text('description'),
  areaName: text('area_name'),
  polygon: jsonb('polygon'), // Array of {lat, lng}
  centerLat: doublePrecision('center_lat'),
  centerLng: doublePrecision('center_lng'),
  bestTimeToExperience: text('best_time'),
  imageUrls: jsonb('image_urls').default([]),
  tags: jsonb('tags').default([]),
  status: text('status').default('PUBLISHED').notNull(),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/** Messages about events a user has joined, shown in the app. */
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: integer('event_id').references(() => events.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('idx_notifications_user').on(t.userId, t.createdAt),
]);

/** Uploaded images. They are small after processing, and the server's disk does not survive a restart. */
export const uploads = pgTable('uploads', {
  name: text('name').primaryKey(),
  contentType: text('content_type').notNull(),
  data: bytea('data').notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const savedTrips = pgTable('saved_trips', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('idx_saved_trips_user').on(t.userId),
]);

/** What admins changed, and when. */
export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  target: text('target'),
  details: jsonb('details'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
