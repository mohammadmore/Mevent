import type { Request, RequestHandler } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { sessionUser, TOKEN_PREFIX } from '../../src/db/accounts.ts';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { HttpError, route } from '../lib/errors.ts';

export type DbUser = typeof users.$inferSelect;
export type Role = 'USER' | 'ORGANIZER' | 'ADMIN';

export interface VerifiedToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}
export type TokenVerifier = (token: string) => Promise<VerifiedToken>;

declare module 'express-serve-static-core' {
  interface Request {
    user?: DbUser;
  }
}

export const verifyFirebaseToken: TokenVerifier = (token) => {
  if (!getApps().length) initializeApp({ projectId: firebaseConfig.projectId });
  return getAuth().verifyIdToken(token);
};

export function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
}

const expired = () => new HttpError(401, 'نشست شما منقضی شده است. لطفا دوباره وارد شوید.', 'SESSION_ENDED');

export function assertNotBlocked(user: DbUser): void {
  if (user.blockedAt) throw new HttpError(403, 'حساب شما از سوی مدیر مسدود شده است.', 'SESSION_ENDED');
}

/** Sets `req.user` when the request carries a token. A bad token is rejected, not ignored. */
export const authenticate = (verifyToken: TokenVerifier): RequestHandler =>
  route(async (req, _res, next) => {
    const token = bearerToken(req);
    if (token) {
      let user: DbUser | null | undefined;
      if (token.startsWith(TOKEN_PREFIX)) user = await sessionUser(token);
      else {
        let uid: string;
        try {
          uid = (await verifyToken(token)).uid;
        } catch {
          throw expired();
        }
        [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
      }
      // Also when the token is fine but its account is gone: the app has to sign in again.
      if (!user) throw expired();
      assertNotBlocked(user);
      req.user = user;
    }
    next();
  });

export const requireAuth: RequestHandler = (req, _res, next) => {
  next(req.user ? undefined : new HttpError(401, 'برای این کار باید وارد حساب خود شوید.'));
};

/** ADMIN always passes. */
export const requireRole = (role: Exclude<Role, 'USER'>): RequestHandler => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'برای این کار باید وارد حساب خود شوید.'));
  if (req.user.role !== 'ADMIN' && req.user.role !== role) {
    return next(new HttpError(403, 'شما به این بخش دسترسی ندارید.'));
  }
  next();
};

/** For handlers that run after `requireAuth`. */
export function currentUser(req: Request): DbUser {
  if (!req.user) throw new HttpError(401, 'برای این کار باید وارد حساب خود شوید.');
  return req.user;
}

export const isAdmin = (req: Request) => req.user?.role === 'ADMIN';

/** The resource must belong to the caller, unless the caller is an admin. */
export function assertOwner(req: Request, ownerId: number | null): void {
  if (currentUser(req).id !== ownerId && !isAdmin(req)) {
    throw new HttpError(403, 'شما به این بخش دسترسی ندارید.');
  }
}
