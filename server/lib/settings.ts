import { inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { settings } from '../../src/db/schema.ts';
import { SIGNUP_METHODS, type SignupMethod } from '../../src/lib/identifiers.ts';
import { SETTING_KEYS } from './validation.ts';

interface Settings extends Record<string, unknown> {
  signup_methods: SignupMethod[];
  require_approval: boolean;
}

/** All settings, with defaults for the ones an admin has not saved. Nothing here is secret. */
export async function readSettings(): Promise<Settings> {
  const rows = await db.select().from(settings).where(inArray(settings.key, SETTING_KEYS));
  return {
    event_categories: ['#ورزشی', '#فرهنگی', '#آموزشی', '#تفریحی'],
    signup_methods: [...SIGNUP_METHODS],
    require_approval: true,
    ...Object.fromEntries(rows.map((r) => [r.key, r.value])),
  };
}
