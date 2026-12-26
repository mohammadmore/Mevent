import type { RequestHandler } from 'express';
import { config } from '../config.ts';

interface Window {
  count: number;
  resetTime: number;
}

/**
 * Fixed-window limiter. Requests are counted per signed-in user when auth ran
 * first, otherwise per IP. `req.ip` honours the `trust proxy` setting, so the
 * X-Forwarded-For header is never read directly (clients can forge it).
 */
export function createRateLimiter(limit: number, windowMs = 60_000): RequestHandler {
  const maxRequests = Math.ceil(limit * config.rateLimitFactor);
  const windows = new Map<string, Window>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, w] of windows) if (now > w.resetTime) windows.delete(key);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = req.user ? `user:${req.user.id}` : `ip:${req.ip}`;
    const now = Date.now();
    let window = windows.get(key);
    if (!window || now > window.resetTime) {
      window = { count: 0, resetTime: now + windowMs };
      windows.set(key, window);
    }
    window.count++;

    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - window.count));
    res.setHeader('X-RateLimit-Reset', Math.ceil(window.resetTime / 1000));

    if (window.count > maxRequests) {
      const retryAfter = Math.ceil((window.resetTime - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        error: 'تعداد درخواست‌های شما بیش از حد مجاز است. لطفا چند ثانیه صبر کنید.',
        retryAfter,
      });
    }
    next();
  };
}
