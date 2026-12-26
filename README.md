# Mevent

Persian (RTL) event discovery: events, places, vibes, itineraries, communities, tickets, a search guide and a trip planner.

**Stack:** React 19, Vite, Tailwind 4 · Express, Drizzle, PostgreSQL · own accounts with a password, and Google through Firebase Auth

## Run it

Needs Node 22+ and PostgreSQL.

```bash
npm install
cp .env.example .env   # fill in the database settings
npm run dev            # http://localhost:3000
```

The server applies the migrations in `drizzle/` when it starts.

The first admin:

- With Google: put your address in `ADMIN_EMAILS` and sign in.
- With a password: make an account in the app, then run `npm run make-admin -- <e-mail, phone or username>`. `ADMIN_EMAILS` does not work here, because nothing proves who owns the address.

Production: `npm run build`, then `npm start` from the project root (the server reads `drizzle/` and `dist/` from there).

## Signing up

People can sign up in three ways: with an e-mail address, with a mobile number, or with neither (a username). An admin chooses which are open, one, two or all three, under **مدیریت سیستم ← تنظیمات ← روش‌های ثبت‌نام**. New Google accounts count as e-mail. The setting is only about new accounts; existing ones can always sign in.

- E-mail addresses and phone numbers are **not verified**: there is no e-mail or SMS service. They give no rights and are never matched with a Google account.
- There is no "forgot password" message for the same reason. Each account gets a recovery code once, at sign-up. An admin can make a new one in the user list.
- Ten wrong passwords lock an account for 10 minutes.

## Checks

| Command | What it does |
| --- | --- |
| `npm run lint` | Type check and ESLint |
| `npm test` | Unit and API tests. **Wipes** the database named by `TEST_DB_NAME` (default `mevent_test`) |
| `npm run db:generate` | Writes a migration after a change to `src/db/schema.ts` |

## Layout

| Path | Contents |
| --- | --- |
| `server.ts`, `server/` | Startup; config, middleware, routes and services |
| `src/db/` | Schema, queries and the migration runner |
| `src/screens/`, `src/components/` | The user interface |
| `src/lib/` | API client, sign-in state, dates, opening hours, filters |
| `scripts/` | Migrations and sample data |

## Limits to know about

- **Payments:** no gateway is connected. Orders for paid events are refused unless `PAYMENT_MODE=mock`, which issues tickets without charging.
- **Refunds:** cancelled tickets wait in the organizer's panel. The money is returned outside the app and then marked there.
- **Uploads:** images are re-encoded and kept in the database, so they survive a restart. With very many images, move them to object storage.
- **One instance:** the cache, rate limits and background jobs live in memory and are not shared between instances.
