import 'dotenv/config';

const list = (value: string | undefined): string[] =>
  (value ?? '').split(',').map((v) => v.trim()).filter(Boolean);

/** Express `trust proxy` value. Cloud Run (K_SERVICE) always has one proxy in front. */
function trustProxy(): number | boolean {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw === '') return process.env.K_SERVICE ? 1 : false;
  const hops = Number(raw);
  return Number.isInteger(hops) ? hops : raw === 'true';
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  // AI Studio only exposes port 3000 and may set PORT for its own proxy, so the
  // override has its own name.
  port: Number(process.env.APP_PORT) || 3000,
  trustProxy: trustProxy(),
  /** Multiplies every rate limit, e.g. for load tests or many users behind one address. */
  rateLimitFactor: Number(process.env.RATE_LIMIT_FACTOR) || 1,
  corsOrigins: list(process.env.CORS_ORIGINS),
  frameAncestors: process.env.FRAME_ANCESTORS
    ? list(process.env.FRAME_ANCESTORS)
    : ["'self'", 'https://aistudio.google.com', 'https://*.google.com', 'https://*.usercontent.goog'],
  adminEmails: list(process.env.ADMIN_EMAILS).map((e) => e.toLowerCase()),
  autoMigrate: process.env.AUTO_MIGRATE !== 'false',
  /** `mock` marks paid tickets as PAID without charging. Anything else refuses paid orders. */
  paymentMode: process.env.PAYMENT_MODE === 'mock' ? 'mock' : 'disabled',
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModels: process.env.GEMINI_MODELS
    ? list(process.env.GEMINI_MODELS)
    : ['gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.1-flash-lite'],
  crawlerAllowedHosts: process.env.CRAWLER_ALLOWED_HOSTS
    ? list(process.env.CRAWLER_ALLOWED_HOSTS).map((h) => h.toLowerCase())
    : ['calendar.iranfair.com', 'iranfair.com', 'evand.com', 'tiwall.com'],
  uploadDir: 'public/uploads',
};
