import './seedGuard.ts';
import { asc, isNull, or, eq } from 'drizzle-orm';
import { createPool, db, dbReady } from '../src/db/index.ts';
import { events } from '../src/db/schema.ts';

// Gives a placeholder picture to every other event that has none. Existing pictures are kept.
async function main() {
  await dbReady;
  const bare = await db.select({ id: events.id }).from(events).where(or(isNull(events.imageUrl), eq(events.imageUrl, ''))).orderBy(asc(events.id));
  const chosen = bare.filter((_, i) => i % 2 === 0);
  for (const { id } of chosen) {
    await db.update(events).set({ imageUrl: `https://picsum.photos/seed/${id}/800/600` }).where(eq(events.id, id));
  }
  console.log(`Added a placeholder picture to ${chosen.length} events.`);
}

main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => createPool().end());
