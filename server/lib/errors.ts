import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  /** `code` lets the app tell errors apart that share a status. */
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

type Handler = (req: Request, res: Response, next: NextFunction) => unknown;

/** Forwards rejected promises to the error handler (Express 4 does not). */
export const route = (handler: Handler): RequestHandler => (req, res, next) => {
  Promise.resolve().then(() => handler(req, res, next)).catch(next);
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
  if (err instanceof ZodError) {
    // Our own messages are Persian; zod's defaults are not meant for users.
    const ours = err.issues.map((i) => i.message).find((m) => /[\u0600-\u06ff]/.test(m));
    return res.status(400).json({
      error: ours ?? 'اطلاعات ارسالی نامعتبر است.',
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'حجم فایل بیش از حد مجاز است (حداکثر ۸ مگابایت).' : 'فایل ارسالی نامعتبر است.',
    });
  }
  const dbCode = err?.cause?.code ?? err?.code;
  if (dbCode === '23503') return res.status(409).json({ error: 'این مورد به چیزی وابسته است که وجود ندارد یا هنوز در حال استفاده است.' });
  if (dbCode === '23505') return res.status(409).json({ error: 'این مورد پیش‌تر ثبت شده است.' });
  // body-parser errors (malformed JSON, payload too large, ...)
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'درخواست نامعتبر است.' });
  }

  console.error(err);
  return res.status(500).json({ error: 'خطای داخلی سرور' });
};
