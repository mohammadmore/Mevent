import { sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/** Great-circle distance in kilometres between a row's coordinates and a point. */
export const distanceKm = (lat: AnyPgColumn, lng: AnyPgColumn, toLat: number, toLng: number): SQL<number> => sql<number>`(
  6371 * 2 * ASIN(LEAST(1, SQRT(
    POWER(SIN(RADIANS(${lat} - ${toLat}::float8) / 2), 2) +
    COS(RADIANS(${toLat}::float8)) * COS(RADIANS(${lat})) *
    POWER(SIN(RADIANS(${lng} - ${toLng}::float8) / 2), 2)
  )))
)`;

/** ~100 m precision: close enough for "near me", and lets nearby users share cache entries. */
export const roundCoord = (value: number) => Math.round(value * 1000) / 1000;
