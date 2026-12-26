import { WORKERS } from './globalSetup.ts';

// Runs before any application code is loaded: the application reads these once, at import.
const worker = Number(process.env.VITEST_POOL_ID || 1);
if (worker > WORKERS) throw new Error(`Only ${WORKERS} test databases exist.`);

Object.assign(process.env, {
  SQL_HOST: process.env.SQL_HOST || 'localhost',
  SQL_USER: process.env.SQL_USER || 'postgres',
  SQL_PASSWORD: process.env.SQL_PASSWORD || 'postgres',
  SQL_DB_NAME: `mevent_test_${worker}`,
  SQL_ADMIN_USER: '',
  TZ: 'UTC',
  RATE_LIMIT_MULTIPLIER: '1000',
  SMS_PROVIDER: 'console',
  // A stand-in for Zarinpal; tests that pay start it (see tests/zarinpal.ts).
  ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000',
  ZARINPAL_BASE_URL: `http://127.0.0.1:${45870 + worker}`,
  S3_ENDPOINT: '',
});
