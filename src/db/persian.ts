import { sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/** Folds Arabic/Persian letter variants so that searches match either spelling. */
export function normalizePersianText(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ئ/g, 'ی')
    .replace(/[\u064B-\u065F]/g, '')
    .toLowerCase()
    .trim();
}

/** SQL counterpart of `normalizePersianText(column).includes(needle)`. */
export const containsNormalized = (column: AnyPgColumn | SQL, normalizedNeedle: string): SQL => sql`
  POSITION(${normalizedNeedle}::text IN
    translate(lower(coalesce(${column}::text, '')), 'يكأإآئ', 'یکااای')) > 0`;
