import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { events, places, trips } from '../db/schema.ts';
import { organizerActive, upcomingCondition } from '../db/events.ts';

// Shared links (Telegram, WhatsApp, ...) read <meta> tags from the HTML, not from the SPA,
// so pages for events, places and trips get their own title, description and image.

const SITE_NAME = 'می‌ونت';
const DEFAULT_DESCRIPTION = 'کشف هوشمند رویدادها، پاتوق‌ها و برنامه‌های سفر';

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

interface PageMeta { title: string; description: string; image?: string | null }

const STATIC_PAGES: Record<string, PageMeta> = {
  '/terms': { title: 'قوانین و مقررات', description: 'شرایط استفاده از می‌ونت، خرید بلیت و ثبت رویداد' },
  '/privacy': { title: 'حریم خصوصی', description: 'چه اطلاعاتی از شما نگه می‌داریم و چطور از آن استفاده می‌کنیم' },
  '/refund-policy': { title: 'لغو و بازپرداخت', description: 'شرایط لغو بلیت و بازگشت وجه' },
  '/about': { title: 'درباره ما', description: 'می‌ونت؛ کشف رویدادها، پاتوق‌ها و برنامه سفر' },
  '/contact': { title: 'تماس با ما', description: 'راه‌های ارتباط با پشتیبانی می‌ونت' },
};

// The app's screens. An address that is none of these answers 404 (the app shows its own message).
const SCREENS = /^\/(?:|map|login|hubs|trip-planner|bored|free|onboarding|create|tickets|saved|profile|notifications|support|friends|organizer|admin|(?:support|together|hubs|invite|vibes|chains|flows|organizers)\/[^/]+)$/;
// Personal or changing screens that search engines should not list.
const PRIVATE_SCREENS = /^\/(?:login|onboarding|create|friends|together|profile|tickets|saved|organizer|admin|notifications|support|trips|invite)(?:\/|$)/;

const intId = (raw: string) => (/^\d{1,10}$/.test(raw) && Number(raw) <= 2147483647 ? Number(raw) : null);

/** The page's own title and picture; `missing` when the address points at something that is not there. */
async function metaFor(pathname: string): Promise<PageMeta | 'missing' | null> {
  const page = STATIC_PAGES[pathname];
  if (page) return page;
  const [, kind, rawId] = pathname.match(/^\/(events|places|trips)\/([^/]+)$/) || [];
  if (!kind) return SCREENS.test(pathname) ? null : 'missing';
  if (kind === 'events') {
    const id = intId(rawId);
    const [e] = id ? await db.select().from(events).where(and(eq(events.id, id), organizerActive())) : [];
    if (!e || !['PUBLISHED', 'CANCELLED'].includes(e.status)) return 'missing';
    return { title: e.title, description: e.description || `${e.city} • ${e.address || ''}`, image: e.imageUrl };
  }
  if (kind === 'places') {
    const id = intId(rawId);
    const [p] = id ? await db.select().from(places).where(eq(places.id, id)) : [];
    if (!p || p.status !== 'PUBLISHED') return 'missing';
    return { title: p.name, description: p.description || p.address || p.city, image: p.imageUrl };
  }
  const [t] = await db.select().from(trips).where(eq(trips.id, rawId));
  if (!t || !t.isPublic) return 'missing';
  return { title: t.title, description: (t.data as any)?.summary || `برنامه سفر به ${t.city}` };
}

/** The page with its own <meta> tags, and the HTTP status it deserves. */
export async function injectPageMeta(html: string, rawPath: string, origin: string): Promise<{ html: string; status: number }> {
  const pathname = rawPath.replace(/\/+$/, '') || '/';
  let found: PageMeta | 'missing' | null = null;
  try {
    found = await metaFor(pathname);
  } catch (err) {
    console.warn('page meta failed:', (err as Error)?.message);
  }
  const status = found === 'missing' ? 404 : 200;
  const meta = found === 'missing' ? null : found;
  const title = meta ? `${meta.title} | ${SITE_NAME}` : `${SITE_NAME} (Mevent)`;
  const description = (meta?.description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').slice(0, 200);
  const image = meta?.image ? (meta.image.startsWith('http') ? meta.image : origin + meta.image) : `${origin}/icons/icon-512.png`;
  const canonical = origin + (pathname === '/' ? '/' : encodeURI(pathname));
  const tags = [
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    ...(status === 404 || PRIVATE_SCREENS.test(pathname) ? ['<meta name="robots" content="noindex">'] : []),
    `<meta property="og:type" content="website">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n    ');
  // Functions, not strings: a title such as "Win $& more" must not be read as a pattern.
  const page = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace('</head>', () => `    ${tags}\n  </head>`);
  return { html: page, status };
}

export function robotsTxt(origin: string) {
  return ['User-agent: *', 'Disallow: /api/', 'Disallow: /admin', 'Disallow: /organizer', 'Disallow: /profile', 'Disallow: /tickets', 'Allow: /', '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

/** Upcoming events, published places and the fixed pages. */
export async function sitemapXml(origin: string) {
  const [ev, pl] = await Promise.all([
    db.select({ id: events.id }).from(events).where(upcomingCondition()).orderBy(desc(events.id)).limit(20_000),
    db.select({ id: places.id }).from(places).where(eq(places.status, 'PUBLISHED')).orderBy(desc(places.id)).limit(20_000),
  ]);
  const paths = ['/', ...Object.keys(STATIC_PAGES), ...ev.map(e => `/events/${e.id}`), ...pl.map(p => `/places/${p.id}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(p => `  <url><loc>${escapeHtml(origin + p)}</loc></url>`).join('\n')}\n</urlset>\n`;
}
