// Persian-aware text matching: Arabic yeh/kaf/alef variants are read as the Persian letters, and
// diacritics and the zero-width non-joiner are dropped. The same rules in JavaScript (for what
// people type) and in SQL (for what is stored, so search runs over all rows).

export function normalizeSearchText(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/\u064A/g, '\u06CC').replace(/\u0643/g, '\u06A9').replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0626/g, '\u06CC')
    .replace(/[\u064B-\u065F\u200c]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

// Constants, not parameters: Postgres uses an expression index only when the text is the same.
export const SEARCH_BEFORE = 'regexp_replace(translate(lower(coalesce(';
export const SEARCH_AFTER = "::text, '')), '\u064A\u0643\u0623\u0625\u0622\u0626', '\u06CC\u06A9\u0627\u0627\u0627\u06CC'), '[\u064B-\u065F\u200c]', '', 'g')";
export const searchExpression = (column: string) => SEARCH_BEFORE + column + SEARCH_AFTER;

export const SEARCH_INDEXES: [name: string, table: string, column: string][] = [
  ['idx_events_title_search', 'events', 'title'],
  ['idx_events_description_search', 'events', 'description'],
  ['idx_events_tags_search', 'events', 'tags'],
  ['idx_events_address_search', 'events', 'address'],
  ['idx_places_name_search', 'places', 'name'],
  ['idx_places_description_search', 'places', 'description'],
  ['idx_places_address_search', 'places', 'address'],
  ['idx_places_type_search', 'places', 'type'],
  ['idx_places_amenities_search', 'places', 'amenities'],
];
