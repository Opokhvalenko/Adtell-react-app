/**
 * Backend lifetimes the Privacy page states. What our own ad server (`/api/bid`) keeps: the `uid`
 * cookie's max age (`UID_COOKIE_MAX_AGE_SECONDS`, `cookie.plugin.ts`) and the impression TTL
 * (`FREQUENCY_WINDOW_HOURS` default, `mongo-ttl.ts`). Update together.
 */
export const AD_SERVER_COOKIE_DAYS = 365;
export const AD_DELIVERY_RETENTION_HOURS = 24;
/**
 * Longest time the backend's Redis cache keeps a Statistics total (`…:summary:<UTC day>` TTL,
 * backend README «Redis cache»; `/stats` rows stay 30 min). Update together.
 */
export const STATS_CACHE_MAX_HOURS = 26;
