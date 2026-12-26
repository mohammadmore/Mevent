import crypto from 'crypto';

// Content-Security-Policy of the website's own pages (production build). Scripts come only from this
// site, so text that slips into a page cannot run. Pictures may come from anywhere: map tiles,
// organizers' own addresses, the eNamad seal.

/** Sites that may show the app in a frame, e.g. FRAME_ANCESTORS="https://portal.example.ir". */
const ancestors = (process.env.FRAME_ANCESTORS || '').split(/[\s,]+/).filter(v => /^https?:\/\/[A-Za-z0-9.*:-]+$/.test(v));

export function pagePolicy(html: string): string {
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  return [
    "default-src 'self'",
    `script-src 'self' ${[...new Set(inline)].join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    'img-src * data: blob:',
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${["'self'", ...ancestors].join(' ')}`,
  ].join('; ');
}
