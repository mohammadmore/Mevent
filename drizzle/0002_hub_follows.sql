CREATE TABLE "hub_follows" (
	"user_id" integer NOT NULL,
	"hub_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "hub_follows_user_id_hub_id_pk" PRIMARY KEY("user_id","hub_id")
);
--> statement-breakpoint
ALTER TABLE "hub_follows" ADD CONSTRAINT "hub_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hub_follows" ADD CONSTRAINT "hub_follows_hub_id_hubs_id_fk" FOREIGN KEY ("hub_id") REFERENCES "public"."hubs"("id") ON DELETE cascade ON UPDATE no action;