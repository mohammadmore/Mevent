import type { Request } from 'express';
import { db } from '../../src/db/index.ts';
import { auditLog } from '../../src/db/schema.ts';

/** Records an admin's change. Never pass a password or a code in `details`. */
export async function audit(req: Request, action: string, target: string | number | null, details?: unknown) {
  await db.insert(auditLog).values({ actorId: req.user?.id ?? null, action, target: target === null ? null : String(target), details });
}
