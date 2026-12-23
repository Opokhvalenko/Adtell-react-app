import { API_BASE } from "@/lib/apiBase";

/**
 * Always the site's own `/api` (Vercel rewrites it to the backend): no env variable or global
 * can point events or stats at another origin, where the session cookie would not be sent.
 */
export const ANALYTICS_EVENTS = `${API_BASE}/analytics/events`;
export const ANALYTICS_STATS = `${API_BASE}/analytics/stats`;
/** The same stats query answered as a CSV file (BOM, CRLF, formulas neutralised by the backend). */
export const ANALYTICS_STATS_EXPORT = `${ANALYTICS_STATS}/export`;
/** Public site-wide totals for the Advertise page; no session needed. */
export const ANALYTICS_SUMMARY = `${API_BASE}/analytics/summary`;
/** The signed-in account's saved Statistics views (`GET`, `POST`, `PUT /:id`, `DELETE /:id`). */
export const ANALYTICS_SAVED_VIEWS = `${API_BASE}/analytics/saved-views`;
/** Days the summary counts, today included (backend `SUMMARY_WINDOW_DAYS`, `analytics/schemas.ts`). */
export const SUMMARY_WINDOW_DAYS = 7;
/**
 * Days the backend keeps raw events, which Stats reads: the live site's Tinybird store
 * (`TINYBIRD_TTL_DAYS`, datafile `ENGINE_TTL`) and the Mongo store (`ANALYTICS_RETENTION_DAYS`
 * default) both keep 8; ClickHouse, local only, keeps them for good. Update together.
 */
export const EVENT_RETENTION_DAYS = 8;
/** Keys and lifetime the analytics module uses (`modules/analytics.module.js`; a test keeps them equal). */
export const ANALYTICS_UID_KEY = "uid";
export const ANALYTICS_SID_KEY = "sid";
export const ANALYTICS_SESSION_MINUTES = 30;
/**
 * The `adapter` of a win served by our own ad server (My ads); the same value as `OWN_AD_SERVER`
 * in `modules/ownAdServer.js` and what `winPayload` sends (a test keeps them equal).
 */
export const OWN_AD_SERVER_ADAPTER = "adtell";
/** The `adapter` every Prebid event carries (`PREBID_ADAPTER` in `modules/prebid.auction.js`). */
export const PREBID_ADAPTER = "prebid";
