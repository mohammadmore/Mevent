import { NextFunction, Response } from 'express';
import { db } from '../db/index.ts';
import { auditLog } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';

// What admins changed. Everything under /api/admin is recorded automatically; the few admin actions
// that share a route with ordinary users call audit() themselves.

/** Request fields worth keeping; anything else (contact details, long texts) stays out of the log. */
const KEPT = ['role', 'blocked', 'action', 'key', 'value', 'ids', 'eventId', 'reason', 'status', 'points', 'url'];

function keptDetails(body: any): Record<string, unknown> | null {
  if (!body || typeof body !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const key of KEPT) {
    const value = body[key];
    if (value !== undefined && value !== null && JSON.stringify(value).length <= 500) out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

export function audit(req: AuthRequest, action: string, target?: string | null, details?: Record<string, unknown> | null) {
  return db.insert(auditLog).values({ actorId: req.dbUser?.id ?? null, action, target: target ?? null, details: details ?? null })
    .then(() => {}, err => console.error('audit log write failed:', err?.message));
}

/** Records each change that succeeded, e.g. "PUT users/:id/role", with the id it was made on. */
export function auditAdminChanges(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || req.dbUser?.role !== 'ADMIN' || !req.route) return;
    const path = String(req.route.path).replace(/^\/api\/admin\//, '');
    audit(req, `${req.method} ${path}`, Object.values(req.params).join('/') || null, keptDetails(req.body));
  });
  next();
}

/** Admin tools that live next to ordinary routes. For the user routes only changes to someone else count. */
const ADMIN_TOOLS = ['/api/users/:id/points', '/api/users/:id/profile', '/api/users/:id/preferences', '/api/jobs/crawler', '/api/crawler/run'];

export function auditAdminTools(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.dbUser?.role !== 'ADMIN') return next();
  res.on('finish', () => {
    const path = String(req.route?.path || '');
    if (res.statusCode >= 400 || !ADMIN_TOOLS.includes(path) || (path !== '/api/users/:id/points' && Number(req.params.id) === req.dbUser!.id)) return;
    audit(req, `${req.method} ${path.replace(/^\/api\//, '')}`, req.params.id || null, keptDetails(req.body));
  });
  next();
}
