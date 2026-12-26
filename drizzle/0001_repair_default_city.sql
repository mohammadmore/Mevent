-- Places and events used to be stored without a city and fell back to the
-- default 'تهران'. Fix the ones whose address starts with another city.
UPDATE "places" SET "city" = v.city
FROM (VALUES ('شیراز'), ('اصفهان'), ('مشهد'), ('رشت'), ('کیش')) AS v(city)
WHERE "places"."city" = 'تهران'
  AND ("places"."address" LIKE v.city || '،%' OR "places"."address" LIKE 'جزیره ' || v.city || '،%');
--> statement-breakpoint
UPDATE "events" SET "city" = v.city
FROM (VALUES ('شیراز'), ('اصفهان'), ('مشهد'), ('رشت'), ('کیش')) AS v(city)
WHERE "events"."city" = 'تهران'
  AND ("events"."address" LIKE v.city || '،%' OR "events"."address" LIKE 'جزیره ' || v.city || '،%');
