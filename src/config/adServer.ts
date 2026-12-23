/**
 * What our own ad server (`/api/bid`) keeps, for the Privacy page. Backend values: the `uid`
 * cookie's max age (`UID_COOKIE_MAX_AGE_SECONDS`, `cookie.plugin.ts`) and the impression TTL
 * (`FREQUENCY_WINDOW_HOURS` default, `mongo-ttl.ts`). Update together.
 */
export const AD_SERVER_COOKIE_DAYS = 365;
export const AD_DELIVERY_RETENTION_HOURS = 24;
