import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { is } from 'drizzle-orm';
import { PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import * as schema from './schema';
import { createInitialTables } from './initialTables';
import { SEARCH_INDEXES, searchExpression } from './searchText';

const { Pool } = pg;

declare global {
  var _postgresPool: pg.Pool | undefined;
  var _dbReady: Promise<void> | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 20, // Connection pool optimization
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });

    // Auto-create columns, tables and indexes on startup. The server awaits `dbReady`
    // before accepting traffic so no request hits a half-migrated schema; it rejects when the
    // database cannot be reached or a needed table or column is missing.
    global._dbReady = initDatabaseSchemaAndIndexes();
    global._dbReady.catch(() => {}); // whoever awaits dbReady reports it
  }
  return global._postgresPool;
};

async function initDatabaseSchemaAndIndexes() {
  // Use admin user for DDL migrations if available
  const adminUser = process.env.SQL_ADMIN_USER;
  const adminPassword = process.env.SQL_ADMIN_PASSWORD;

  const adminPool = adminUser ? new Pool({
    host: process.env.SQL_HOST,
    user: adminUser,
    password: adminPassword,
    database: process.env.SQL_DB_NAME,
    max: 2,
    connectionTimeoutMillis: 5000,
  }) : global._postgresPool;

  if (!adminPool) return;

  // The database may still be starting (server reboot): give it half a minute.
  for (let attempt = 1; ; attempt++) {
    try {
      await adminPool.query('SELECT 1');
      break;
    } catch (err: any) {
      if (attempt >= 10) throw new Error(`cannot connect to the database: ${err?.message || err}`);
      console.warn(`Database is not reachable yet (${err?.message || err}); trying again...`);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  await createInitialTables(adminPool);

  const alterQueries = [
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS capacity INTEGER DEFAULT 100;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS cost INTEGER DEFAULT 0;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'UGC';",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'PUBLISHED';",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS image_url TEXT;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS ticket_url TEXT;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS address TEXT;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS end_time TIMESTAMP;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'USER';",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS preferences JSONB DEFAULT '[]'::jsonb;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS points INTEGER DEFAULT 0;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;",
    "ALTER TABLE hubs ADD COLUMN IF NOT EXISTS followers_count INTEGER DEFAULT 0;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS advanced_details JSONB DEFAULT '{}'::jsonb;",
    "ALTER TABLE places ADD COLUMN IF NOT EXISTS advanced_details JSONB DEFAULT '{}'::jsonb;",
    "ALTER TABLE vibes ADD COLUMN IF NOT EXISTS advanced_details JSONB DEFAULT '{}'::jsonb;",
    "ALTER TABLE places ADD COLUMN IF NOT EXISTS created_by_id INTEGER;",
    "ALTER TABLE vibes ADD COLUMN IF NOT EXISTS created_by_id INTEGER;",
    "ALTER TABLE flows ADD COLUMN IF NOT EXISTS created_by_id INTEGER;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by_id INTEGER;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_status TEXT NOT NULL DEFAULT 'NONE';",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_request_note TEXT;",
    "UPDATE users SET organizer_status = 'APPROVED' WHERE role IN ('ORGANIZER', 'ADMIN') AND organizer_status = 'NONE';",
    "UPDATE users SET invite_code = upper(substr(md5(random()::text || id::text), 1, 8)) WHERE invite_code IS NULL;",
    `CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      quantity INTEGER NOT NULL DEFAULT 1,
      subtotal INTEGER NOT NULL,
      discount INTEGER NOT NULL DEFAULT 0,
      points_used INTEGER NOT NULL DEFAULT 0,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      gateway TEXT,
      authority TEXT,
      ref_id TEXT,
      expires_at TIMESTAMP,
      paid_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS order_id INTEGER;",
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';",
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS code TEXT UNIQUE;",
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS holder_label TEXT;",
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS used_at TIMESTAMP;",
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP;",
    "UPDATE tickets SET code = upper(substr(md5(random()::text || id::text), 1, 10)) WHERE code IS NULL;",
    `CREATE TABLE IF NOT EXISTS hub_members (
      hub_id INTEGER NOT NULL REFERENCES hubs(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT now(),
      PRIMARY KEY (hub_id, user_id)
    );`,
    `CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      city TEXT NOT NULL,
      data JSONB NOT NULL,
      is_public BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP DEFAULT now(),
      updated_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      url TEXT,
      dedupe_key TEXT UNIQUE,
      read_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      keys JSONB NOT NULL,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS reports (
      id SERIAL PRIMARY KEY,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      details TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      resolved_by_id INTEGER,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS point_transactions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      ref_type TEXT,
      ref_id INTEGER,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE UNLOGGED TABLE IF NOT EXISTS cache_entries (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      expires_at TIMESTAMP NOT NULL
    );`,
    `CREATE TABLE IF NOT EXISTS otp_codes (
      id SERIAL PRIMARY KEY,
      phone TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'LOGIN',
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TIMESTAMP NOT NULL,
      consumed_at TIMESTAMP,
      ip TEXT,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id SERIAL PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_agent TEXT,
      ip TEXT,
      expires_at TIMESTAMP NOT NULL,
      last_seen_at TIMESTAMP DEFAULT now(),
      created_at TIMESTAMP DEFAULT now()
    );`,
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS sms_reminders BOOLEAN NOT NULL DEFAULT true;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'NONE';",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_type TEXT;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_data JSONB;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_note TEXT;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_submitted_at TIMESTAMP;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_reviewed_at TIMESTAMP;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_reviewed_by_id INTEGER;",
    `CREATE TABLE IF NOT EXISTS sms_messages (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      phone TEXT NOT NULL,
      kind TEXT NOT NULL,
      params JSONB NOT NULL DEFAULT '{}'::jsonb,
      dedupe_key TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      provider TEXT,
      last_error TEXT,
      next_attempt_at TIMESTAMP NOT NULL DEFAULT now(),
      sent_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_id INTEGER;",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_discount INTEGER NOT NULL DEFAULT 0;",
    `CREATE TABLE IF NOT EXISTS coupons (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      organizer_id INTEGER REFERENCES users(id),
      event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      value INTEGER NOT NULL,
      max_discount INTEGER,
      min_amount INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      per_user_limit INTEGER NOT NULL DEFAULT 1,
      starts_at TIMESTAMP,
      ends_at TIMESTAMP,
      active BOOLEAN NOT NULL DEFAULT true,
      created_by_id INTEGER NOT NULL,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS coupon_redemptions (
      id SERIAL PRIMARY KEY,
      coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      discount INTEGER NOT NULL,
      created_at TIMESTAMP DEFAULT now()
    );`,
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS cancel_reason TEXT;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS postponed_from TIMESTAMP;",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS moods JSONB NOT NULL DEFAULT '[]'::jsonb;",
    "ALTER TABLE places ADD COLUMN IF NOT EXISTS moods JSONB NOT NULL DEFAULT '[]'::jsonb;",
    `CREATE TABLE IF NOT EXISTS refunds (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      ticket_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      amount INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'REQUESTED',
      paid_at TIMESTAMP,
      paid_by_id INTEGER,
      created_at TIMESTAMP DEFAULT now()
    );`,
    // Refund requests made before the refunds table existed (whole orders only).
    `INSERT INTO refunds (order_id, user_id, event_id, amount, reason)
      SELECT o.id, o.user_id, o.event_id, o.amount, 'USER_CANCEL' FROM orders o
      WHERE o.status = 'REFUND_REQUESTED' AND NOT EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = o.id);`,
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS transferred_from_id INTEGER;",
    "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMP;",
    `CREATE TABLE IF NOT EXISTS waitlist_entries (
      id SERIAL PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'WAITING',
      offered_at TIMESTAMP,
      offer_expires_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS ticket_transfers (
      id SERIAL PRIMARY KEY,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      from_user_id INTEGER NOT NULL REFERENCES users(id),
      to_phone TEXT NOT NULL,
      to_user_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'PENDING',
      responded_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS error_groups (
      id SERIAL PRIMARY KEY,
      fingerprint TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL,
      message TEXT NOT NULL,
      stack TEXT,
      path TEXT,
      count INTEGER NOT NULL DEFAULT 1,
      last_user_id INTEGER,
      resolved BOOLEAN NOT NULL DEFAULT false,
      first_seen TIMESTAMP NOT NULL DEFAULT now(),
      last_seen TIMESTAMP NOT NULL DEFAULT now(),
      last_alert_at TIMESTAMP
    );`,
    `CREATE TABLE IF NOT EXISTS support_tickets (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      order_id INTEGER,
      event_id INTEGER,
      last_message_at TIMESTAMP NOT NULL DEFAULT now(),
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS support_messages (
      id SERIAL PRIMARY KEY,
      ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id),
      is_staff BOOLEAN NOT NULL DEFAULT false,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT now()
    );`,
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS share_attendance BOOLEAN NOT NULL DEFAULT true;",
    `CREATE TABLE IF NOT EXISTS friendships (
      id SERIAL PRIMARY KEY,
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'PENDING',
      responded_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS user_blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS companion_posts (
      id SERIAL PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS companion_requests (
      id SERIAL PRIMARY KEY,
      post_id INTEGER NOT NULL REFERENCES companion_posts(id) ON DELETE CASCADE,
      from_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      responded_at TIMESTAMP,
      last_message_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS companion_messages (
      id SERIAL PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES companion_requests(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS backups (
      id SERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      day TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'RUNNING',
      location TEXT,
      file_name TEXT,
      size_bytes INTEGER,
      error TEXT,
      started_at TIMESTAMP NOT NULL DEFAULT now(),
      finished_at TIMESTAMP
    );`,
    `CREATE UNLOGGED TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at TIMESTAMP NOT NULL
    );`,
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMP;",
    `CREATE TABLE IF NOT EXISTS credentials (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      method TEXT NOT NULL,
      identifier TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      recovery_hash TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMP,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS invite_rewards (
      key TEXT PRIMARY KEY,
      created_at TIMESTAMP DEFAULT now()
    );`,
    `CREATE TABLE IF NOT EXISTS audit_log (
      id SERIAL PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target TEXT,
      details JSONB,
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );`,
    "ALTER TABLE hubs ADD COLUMN IF NOT EXISTS join_key TEXT;",
    "UPDATE hubs SET join_key = substr(md5(random()::text || id::text), 1, 16) WHERE join_key IS NULL;",
    "ALTER TABLE hubs ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PUBLISHED';",
    `CREATE TABLE IF NOT EXISTS uploads (
      name TEXT PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_private BOOLEAN NOT NULL DEFAULT false,
      size INTEGER NOT NULL,
      checked_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );`,
    // Double rows from simultaneous clicks, before the unique index below.
    `DELETE FROM interactions a USING interactions b
      WHERE a.user_id = b.user_id AND a.event_id = b.event_id AND a.type = b.type AND a.id > b.id;`,
  ];

  for (const q of alterQueries) {
    try {
      await adminPool.query(q);
    } catch (e: any) {
      // Ignore if column exists or permission restricted, but make real problems visible.
      if (!/already exists|duplicate/i.test(e?.message || '')) {
        console.warn('Schema migration step failed:', e?.message, '\n', q.slice(0, 120));
      }
    }
  }

  const indexQueries = [
    'CREATE INDEX IF NOT EXISTS idx_events_start_status ON events (start_time, status);',
    'CREATE INDEX IF NOT EXISTS idx_events_lat_lng ON events (lat, lng);',
    'CREATE INDEX IF NOT EXISTS idx_interactions_user_type ON interactions (user_id, type);',
    'CREATE INDEX IF NOT EXISTS idx_interactions_event_type ON interactions (event_id, type);',
    'CREATE INDEX IF NOT EXISTS idx_tickets_event_id ON tickets (event_id);',
    'CREATE INDEX IF NOT EXISTS idx_users_uid ON users (uid);',
    'CREATE INDEX IF NOT EXISTS idx_events_city_status ON events (city, status);',
    'CREATE INDEX IF NOT EXISTS idx_places_city_status ON places (city, status);',
    'CREATE INDEX IF NOT EXISTS idx_orders_authority ON orders (authority);',
    'CREATE INDEX IF NOT EXISTS idx_orders_status_expires ON orders (status, expires_at);',
    'CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets (user_id);',
    'CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at);',
    'CREATE INDEX IF NOT EXISTS idx_point_tx_user ON point_transactions (user_id, created_at);',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_reports_reporter_target ON reports (reporter_id, target_type, target_id);',
    'CREATE INDEX IF NOT EXISTS idx_trips_user ON trips (user_id);',
    'CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_codes (phone, created_at);',
    'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);',
    'CREATE INDEX IF NOT EXISTS idx_sms_status_next ON sms_messages (status, next_attempt_at);',
    'CREATE INDEX IF NOT EXISTS idx_users_kyc_status ON users (kyc_status);',
    'CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_user ON coupon_redemptions (coupon_id, user_id);',
    'CREATE INDEX IF NOT EXISTS idx_coupons_organizer ON coupons (organizer_id);',
    'CREATE INDEX IF NOT EXISTS idx_refunds_status_event ON refunds (status, event_id);',
    'CREATE INDEX IF NOT EXISTS idx_refunds_order ON refunds (order_id);',
    'CREATE INDEX IF NOT EXISTS idx_waitlist_event_status ON waitlist_entries (event_id, status);',
    // One open waiting-list entry per person and event; one pending transfer per ticket.
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_waitlist_open ON waitlist_entries (event_id, user_id) WHERE status IN ('WAITING', 'OFFERED');",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_transfer_pending ON ticket_transfers (ticket_id) WHERE status = 'PENDING';",
    'CREATE INDEX IF NOT EXISTS idx_transfers_phone_status ON ticket_transfers (to_phone, status);',
    'CREATE INDEX IF NOT EXISTS idx_support_status ON support_tickets (status, last_message_at);',
    'CREATE INDEX IF NOT EXISTS idx_support_user ON support_tickets (user_id);',
    'CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON support_messages (ticket_id);',
    // One friendship row per pair, whichever side asked.
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_friendships_pair ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));',
    'CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships (addressee_id, status);',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_user_blocks ON user_blocks (blocker_id, blocked_id);',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_companion_posts ON companion_posts (event_id, user_id);',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_companion_requests ON companion_requests (post_id, from_user_id);',
    'CREATE INDEX IF NOT EXISTS idx_companion_messages_request ON companion_messages (request_id, id);',
    'CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at);',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_interactions ON interactions (user_id, event_id, type);',
    'CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id);',
    'CREATE INDEX IF NOT EXISTS idx_orders_event ON orders (event_id);',
    'CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets (order_id);',
    'CREATE INDEX IF NOT EXISTS idx_refunds_user ON refunds (user_id);',
    'CREATE INDEX IF NOT EXISTS idx_uploads_user ON uploads (user_id, created_at);',
    'CREATE INDEX IF NOT EXISTS idx_events_organizer ON events (organizer_id);',
    // One account per identity document while it is being checked or is verified.
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_national_id ON users ((kyc_data->>'nationalId')) WHERE kyc_status IN ('PENDING', 'VERIFIED') AND kyc_type = 'INDIVIDUAL';",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_company_id ON users ((kyc_data->>'companyId')) WHERE kyc_status IN ('PENDING', 'VERIFIED') AND kyc_type = 'COMPANY';",
    // One account per phone number.
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone ON users (phone) WHERE phone IS NOT NULL;',
  ];

  for (const query of indexQueries) {
    try {
      await adminPool.query(query);
    } catch (e: any) {
      if (/already exists/i.test(e?.message || '')) continue;
      // A missing index makes things slow; a missing unique index also lets duplicates in.
      console.warn(`${/UNIQUE/.test(query) ? 'IMPORTANT: unique index' : 'Index'} was not created:`, e?.message, '\n', query.slice(0, 120));
    }
  }

  // Text search ("contains") without reading the whole table. Needs the pg_trgm extension, which
  // some hosts do not allow; search still works without it, only slower.
  try {
    await adminPool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
    for (const [name, table, column] of SEARCH_INDEXES) {
      await adminPool.query(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin ((${searchExpression(column)}) gin_trgm_ops);`);
    }
  } catch (e: any) {
    console.log('Search indexes are not available on this database:', e?.message);
  }

  await assertSchemaComplete(adminPool);

  if (adminUser) {
    try {
      await adminPool.end();
    } catch (e) {}
  }
}

/** Every table and column the program uses must exist, whoever created them. */
async function assertSchemaComplete(p: pg.Pool) {
  const { rows } = await p.query(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = ANY (current_schemas(false))`);
  const existing = new Set(rows.map(r => `${r.table_name}.${r.column_name}`));
  const missing: string[] = [];
  for (const value of Object.values(schema)) {
    if (!is(value, PgTable)) continue;
    const { name, columns } = getTableConfig(value);
    for (const c of columns) if (!existing.has(`${name}.${c.name}`)) missing.push(`${name}.${c.name}`);
  }
  if (missing.length) {
    throw new Error(`the database is missing: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ` and ${missing.length - 20} more` : ''}. `
      + 'Let the database user (or SQL_ADMIN_USER) create and change tables, and restart.');
  }
}

const pool = createPool();
export const db = drizzle(pool, { schema });
export const dbReady: Promise<void> = global._dbReady || Promise.resolve();
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
