-- Idempotent on purpose: it creates the full schema on an empty database and only
-- adds what is missing on a database that predates migrations.
CREATE TABLE IF NOT EXISTS "chains" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"cover_image" text,
	"organizer_id" integer NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "chains"
  ADD COLUMN IF NOT EXISTS "name" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "cover_image" text,
  ADD COLUMN IF NOT EXISTS "organizer_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED' NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "events" (
	"place_id" integer,
	"chain_id" integer,
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"start_time" timestamp,
	"end_time" timestamp,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"fuzzy_time" text,
	"website" text,
	"instagram" text,
	"telegram" text,
	"twitter" text,
	"currency" text DEFAULT 'IRT',
	"cost" integer DEFAULT 0 NOT NULL,
	"capacity" integer DEFAULT 100 NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hub_ids" jsonb DEFAULT '[]'::jsonb,
	"gallery_urls" jsonb DEFAULT '[]'::jsonb,
	"hub_id" integer,
	"organizer_id" integer NOT NULL,
	"co_organizer_ids" jsonb DEFAULT '[]'::jsonb,
	"advanced_details" jsonb DEFAULT '{}'::jsonb,
	"source" text DEFAULT 'UGC' NOT NULL,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"image_url" text,
	"ticket_url" text,
	"bg_icon" text DEFAULT 'Ticket',
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "events"
  ADD COLUMN IF NOT EXISTS "place_id" integer,
  ADD COLUMN IF NOT EXISTS "chain_id" integer,
  ADD COLUMN IF NOT EXISTS "title" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "start_time" timestamp,
  ADD COLUMN IF NOT EXISTS "end_time" timestamp,
  ADD COLUMN IF NOT EXISTS "address" text,
  ADD COLUMN IF NOT EXISTS "lat" double precision,
  ADD COLUMN IF NOT EXISTS "lng" double precision,
  ADD COLUMN IF NOT EXISTS "fuzzy_time" text,
  ADD COLUMN IF NOT EXISTS "website" text,
  ADD COLUMN IF NOT EXISTS "instagram" text,
  ADD COLUMN IF NOT EXISTS "telegram" text,
  ADD COLUMN IF NOT EXISTS "twitter" text,
  ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'IRT',
  ADD COLUMN IF NOT EXISTS "cost" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "capacity" integer DEFAULT 100 NOT NULL,
  ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "hub_ids" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "gallery_urls" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "hub_id" integer,
  ADD COLUMN IF NOT EXISTS "organizer_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "co_organizer_ids" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "advanced_details" jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'UGC' NOT NULL,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED' NOT NULL,
  ADD COLUMN IF NOT EXISTS "image_url" text,
  ADD COLUMN IF NOT EXISTS "ticket_url" text,
  ADD COLUMN IF NOT EXISTS "bg_icon" text DEFAULT 'Ticket',
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "flows" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"cover_image" text,
	"active_from" timestamp,
	"active_to" timestamp,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "flows"
  ADD COLUMN IF NOT EXISTS "title" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "cover_image" text,
  ADD COLUMN IF NOT EXISTS "active_from" timestamp,
  ADD COLUMN IF NOT EXISTS "active_to" timestamp,
  ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED' NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hubs" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"owner_id" integer NOT NULL,
	"type" text NOT NULL,
	"image_url" text,
	"followers_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "hubs"
  ADD COLUMN IF NOT EXISTS "name" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "owner_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "type" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "image_url" text,
  ADD COLUMN IF NOT EXISTS "followers_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "interactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"event_id" integer NOT NULL,
	"type" text NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "interactions"
  ADD COLUMN IF NOT EXISTS "user_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "event_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "type" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "metadata" jsonb,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "movies" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"trailer_url" text,
	"cover_image" text,
	"duration_minutes" integer,
	"tags" jsonb DEFAULT '[]'::jsonb,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "movies"
  ADD COLUMN IF NOT EXISTS "title" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "trailer_url" text,
  ADD COLUMN IF NOT EXISTS "cover_image" text,
  ADD COLUMN IF NOT EXISTS "duration_minutes" integer,
  ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED' NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "places" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"type" text DEFAULT 'CAFE' NOT NULL,
	"working_hours" text,
	"holidays" text,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"amenities" jsonb DEFAULT '[]'::jsonb,
	"image_url" text,
	"gallery_urls" jsonb DEFAULT '[]'::jsonb,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "places"
  ADD COLUMN IF NOT EXISTS "name" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "type" text DEFAULT 'CAFE' NOT NULL,
  ADD COLUMN IF NOT EXISTS "working_hours" text,
  ADD COLUMN IF NOT EXISTS "holidays" text,
  ADD COLUMN IF NOT EXISTS "address" text,
  ADD COLUMN IF NOT EXISTS "lat" double precision,
  ADD COLUMN IF NOT EXISTS "lng" double precision,
  ADD COLUMN IF NOT EXISTS "amenities" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "image_url" text,
  ADD COLUMN IF NOT EXISTS "gallery_urls" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED' NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "point_awards" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"event_id" integer,
	"reason" text NOT NULL,
	"points" integer NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "settings_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "settings"
  ADD COLUMN IF NOT EXISTS "key" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "value" jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "updated_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "showtimes" (
	"id" serial PRIMARY KEY NOT NULL,
	"movie_id" integer NOT NULL,
	"place_id" integer NOT NULL,
	"start_time" timestamp NOT NULL,
	"end_time" timestamp,
	"price" integer DEFAULT 0 NOT NULL,
	"capacity" integer,
	"tickets_sold" integer DEFAULT 0
);
--> statement-breakpoint
ALTER TABLE "showtimes"
  ADD COLUMN IF NOT EXISTS "movie_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "place_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "start_time" timestamp NOT NULL,
  ADD COLUMN IF NOT EXISTS "end_time" timestamp,
  ADD COLUMN IF NOT EXISTS "price" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "capacity" integer,
  ADD COLUMN IF NOT EXISTS "tickets_sold" integer DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tickets" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"event_id" integer NOT NULL,
	"payment_status" text DEFAULT 'PENDING' NOT NULL,
	"payment_id" text,
	"amount" integer NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "tickets"
  ADD COLUMN IF NOT EXISTS "user_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "event_id" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "payment_status" text DEFAULT 'PENDING' NOT NULL,
  ADD COLUMN IF NOT EXISTS "payment_id" text,
  ADD COLUMN IF NOT EXISTS "amount" integer NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"name" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"email" text,
	"phone" text,
	"role" text DEFAULT 'USER' NOT NULL,
	"preferences" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"website" text,
	"instagram" text,
	"telegram" text,
	"twitter" text,
	"cover_image" text,
	"bio" text,
	"organizer_type" text DEFAULT 'INDIVIDUAL',
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "uid" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "name" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "email" text,
  ADD COLUMN IF NOT EXISTS "phone" text,
  ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'USER' NOT NULL,
  ADD COLUMN IF NOT EXISTS "preferences" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "points" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "lat" double precision,
  ADD COLUMN IF NOT EXISTS "lng" double precision,
  ADD COLUMN IF NOT EXISTS "website" text,
  ADD COLUMN IF NOT EXISTS "instagram" text,
  ADD COLUMN IF NOT EXISTS "telegram" text,
  ADD COLUMN IF NOT EXISTS "twitter" text,
  ADD COLUMN IF NOT EXISTS "cover_image" text,
  ADD COLUMN IF NOT EXISTS "bio" text,
  ADD COLUMN IF NOT EXISTS "organizer_type" text DEFAULT 'INDIVIDUAL',
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vibes" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"city" text DEFAULT 'تهران' NOT NULL,
	"description" text,
	"area_name" text,
	"polygon" jsonb,
	"center_lat" double precision,
	"center_lng" double precision,
	"best_time" text,
	"image_urls" jsonb DEFAULT '[]'::jsonb,
	"tags" jsonb DEFAULT '[]'::jsonb,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "vibes"
  ADD COLUMN IF NOT EXISTS "title" text NOT NULL,
  ADD COLUMN IF NOT EXISTS "city" text DEFAULT 'تهران' NOT NULL,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "area_name" text,
  ADD COLUMN IF NOT EXISTS "polygon" jsonb,
  ADD COLUMN IF NOT EXISTS "center_lat" double precision,
  ADD COLUMN IF NOT EXISTS "center_lng" double precision,
  ADD COLUMN IF NOT EXISTS "best_time" text,
  ADD COLUMN IF NOT EXISTS "image_urls" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED' NOT NULL,
  ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now();
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."chains"'::regclass AND a.attname = 'organizer_id'
  ) THEN
    ALTER TABLE "chains" ADD CONSTRAINT "chains_organizer_id_users_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."events"'::regclass AND a.attname = 'place_id'
  ) THEN
    ALTER TABLE "events" ADD CONSTRAINT "events_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."events"'::regclass AND a.attname = 'chain_id'
  ) THEN
    ALTER TABLE "events" ADD CONSTRAINT "events_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."events"'::regclass AND a.attname = 'hub_id'
  ) THEN
    ALTER TABLE "events" ADD CONSTRAINT "events_hub_id_hubs_id_fk" FOREIGN KEY ("hub_id") REFERENCES "public"."hubs"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."events"'::regclass AND a.attname = 'organizer_id'
  ) THEN
    ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_users_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."hubs"'::regclass AND a.attname = 'owner_id'
  ) THEN
    ALTER TABLE "hubs" ADD CONSTRAINT "hubs_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."interactions"'::regclass AND a.attname = 'user_id'
  ) THEN
    ALTER TABLE "interactions" ADD CONSTRAINT "interactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."interactions"'::regclass AND a.attname = 'event_id'
  ) THEN
    ALTER TABLE "interactions" ADD CONSTRAINT "interactions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."point_awards"'::regclass AND a.attname = 'user_id'
  ) THEN
    ALTER TABLE "point_awards" ADD CONSTRAINT "point_awards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."point_awards"'::regclass AND a.attname = 'event_id'
  ) THEN
    ALTER TABLE "point_awards" ADD CONSTRAINT "point_awards_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."showtimes"'::regclass AND a.attname = 'movie_id'
  ) THEN
    ALTER TABLE "showtimes" ADD CONSTRAINT "showtimes_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."showtimes"'::regclass AND a.attname = 'place_id'
  ) THEN
    ALTER TABLE "showtimes" ADD CONSTRAINT "showtimes_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."tickets"'::regclass AND a.attname = 'user_id'
  ) THEN
    ALTER TABLE "tickets" ADD CONSTRAINT "tickets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."tickets"'::regclass AND a.attname = 'event_id'
  ) THEN
    ALTER TABLE "tickets" ADD CONSTRAINT "tickets_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_events_start_status" ON "events" USING btree ("start_time","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_events_lat_lng" ON "events" USING btree ("lat","lng");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_events_organizer" ON "events" USING btree ("organizer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_interactions_user_type" ON "interactions" USING btree ("user_id","type");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_interactions_event_type" ON "interactions" USING btree ("event_id","type");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_point_awards" ON "point_awards" USING btree ("user_id","event_id","reason");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tickets_event_id" ON "tickets" USING btree ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tickets_user_id" ON "tickets" USING btree ("user_id");
