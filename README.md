# Mevent

Persian (RTL) event discovery: events, places, vibes, itineraries, communities, tickets, a search guide and a trip planner.

**Stack:** React 19, Vite, Tailwind 4 · Express, Drizzle, PostgreSQL · Firebase Auth

## Run it

Needs Node 22+ and PostgreSQL.

```bash
npm install
cp .env.example .env   # fill in the database settings
npm run dev            # http://localhost:3000
```

The server applies the migrations in `drizzle/` when it starts. Put your own address in `ADMIN_EMAILS` to become the first admin the next time you sign in.

Production: `npm run build`, then `npm start` from the project root (the server reads `drizzle/` and `dist/` from there).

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
- **Uploads:** images are saved in `public/uploads` on local disk. Cloud Run discards that disk, so production needs object storage.
- **One instance:** the cache, rate limits and background jobs live in memory and are not shared between instances.
