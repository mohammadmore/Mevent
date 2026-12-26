import { inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { events, users } from '../db/schema.ts';
import { AuthRequest, isAdmin } from '../middleware/auth.ts';

// Who may do what with an event.
//   owner (and admins): everything
//   co-organizer: edits the details, sees the numbers and the guest list, and checks people in;
//     not the price, the team, publishing, rescheduling, cancelling or deleting.

type Owned = Pick<typeof events.$inferSelect, 'organizerId' | 'coOrganizerIds'>;

export const ownsEvent = (req: AuthRequest, event: Owned) => Boolean(req.dbUser) && (event.organizerId === req.dbUser!.id || isAdmin(req));

/** The owner, an admin, or a co-organizer who still has an organizer account. */
export function canRunEvent(req: AuthRequest, event: Owned) {
  if (ownsEvent(req, event)) return true;
  return req.dbUser?.role === 'ORGANIZER' && Array.isArray(event.coOrganizerIds) && (event.coOrganizerIds as unknown[]).includes(req.dbUser.id);
}

/**
 * The team to save: no duplicates, not the owner, and only organizers. People already on the team
 * stay even if they lost the role since. Returns null when a new member is not an organizer.
 */
export async function checkTeam(ids: number[], ownerId: number, current: unknown): Promise<number[] | null> {
  const team = [...new Set(ids)].filter(id => id !== ownerId).slice(0, 20);
  const before = Array.isArray(current) ? current : [];
  const added = team.filter(id => !before.includes(id));
  if (added.length) {
    const known = await db.select({ id: users.id, role: users.role }).from(users).where(inArray(users.id, added));
    if (known.filter(u => u.role !== 'USER').length !== added.length) return null;
  }
  return team;
}
