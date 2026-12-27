import { ADS_DEBUG } from "virtual:ads-config";

/**
 * The ad event log on `window.__adslog`, newest first. Ad Demo stats and the dev debug page read it.
 * It lives as long as the tab, so it is capped: without a cap every auction and every page change
 * would add to it for the whole session.
 */

/**
 * One auction on the busiest page (4 slots, one bidder each) logs about 25 entries; a test that
 * fires every subscribed Prebid event once per slot counts 62. So 200 holds the last few auctions
 * for the Ad Demo stats. Only the number of entries is capped, not the size of their payloads.
 */
export const ADS_LOG_MAX = 200;

/** The debug page offers up to 1000 rows (its largest limit), so with ADS_DEBUG the log keeps that many. */
export const ADS_DEBUG_LOG_MAX = 1000;

/**
 * Adds `item` at the front of `window.__adslog` and drops the oldest entries past `max`.
 * A missing log, or a value that is not an array, starts a new log.
 * A `max` that is not a whole number of 0 or more (a missing argument) falls back to `ADS_LOG_MAX`:
 * setting `length` to it would throw inside the auction.
 * @param {unknown} item
 * @param {number} max
 */
export function pushAdsLog(item, max) {
	const cap = Number.isInteger(max) && max >= 0 ? max : ADS_LOG_MAX;
	const w = window;
	if (!Array.isArray(w.__adslog)) w.__adslog = [];
	const log = w.__adslog;
	log.unshift(item);
	log.length = Math.min(log.length, cap);
}

/** How many entries this build keeps: the debug page's largest limit with ADS_DEBUG. */
const LOG_MAX = ADS_DEBUG ? ADS_DEBUG_LOG_MAX : ADS_LOG_MAX;

/**
 * One ad event: into the log, and out as an `ads:prebid` window event for a page already open
 * (Ad Demo's table, the debug page).
 * @param {string} type
 * @param {unknown} payload
 */
export function logAdEvent(type, payload) {
	const item = { ts: Date.now(), type, payload };
	pushAdsLog(item, LOG_MAX);
	window.dispatchEvent(new CustomEvent("ads:prebid", { detail: item }));
	if (ADS_DEBUG) console.log("[ads]", type, payload);
}
