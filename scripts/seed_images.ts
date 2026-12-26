import 'dotenv/config';
import { eq, isNull } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { events } from '../src/db/schema.ts';

/** Gives a placeholder image to events that have none. Existing images are kept. */
async function run() {
  const missing = await db.select({ id: events.id }).from(events).where(isNull(events.imageUrl));
  for (const { id } of missing) {
    await db.update(events).set({ imageUrl: `https://picsum.photos/seed/${id}/800/600` }).where(eq(events.id, id));
  }
  console.log(`Added ${missing.length} images`);
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
