/**
 * Reports an ad that reached a slot: to Ad Demo's event log and to the backend stats. Shared by
 * the auction and the house slots, so both send the same, schema-safe event.
 */
import { logAdEvent } from "/modules/adsLog.js";
import { OWN_AD_SERVER } from "/modules/ownAdServer.js";

/** Limits of the backend's analytics schema: one event outside them fails the whole batch. */
export const WIN_LIMITS = Object.freeze({
	maxCpm: 1000,
	maxAdUnitCode: 128,
	maxBidder: 64,
	maxCreativeId: 128,
});
const CURRENCY_CODE = /^[A-Z]{3}$/;

/** First `max` characters by code point: a cut never splits an emoji into a lone surrogate. */
function clip(value, max) {
	return Array.from(String(value ?? ""))
		.slice(0, max)
		.join("");
}
const DEFAULT_CURRENCY = "USD";
/** The adapter name Prebid's own events carry in the backend stats. */
const PREBID_ADAPTER = "prebid";

/**
 * A rendered winner as one analytics event. Own ad server bids carry only `bidderCode`, and
 * every field is kept inside the backend's limits (CPM 0..1000, three-letter currency, short
 * strings), because the backend rejects the whole batch for one bad event.
 */
export function winPayload(winner) {
	// Same order as pickWinner: own ad server bids carry only `bidderCode`
	const bidder = clip(winner.bidderCode || winner.bidder, WIN_LIMITS.maxBidder);
	const cpm = Number(winner.cpm);
	const cur = String(winner.currency ?? winner.cur ?? "").toUpperCase();
	return {
		adUnitCode: clip(winner.adUnitCode, WIN_LIMITS.maxAdUnitCode),
		bidder,
		adapter: bidder === OWN_AD_SERVER ? OWN_AD_SERVER : PREBID_ADAPTER,
		cpm: Number.isFinite(cpm)
			? Math.min(Math.max(cpm, 0), WIN_LIMITS.maxCpm)
			: 0,
		cur: CURRENCY_CODE.test(cur) ? cur : DEFAULT_CURRENCY,
		creativeId: clip(winner.creativeId, WIN_LIMITS.maxCreativeId),
	};
}

/**
 * Our renderer, not Prebid's, puts the winner on the page, so Prebid never emits `bidWon` for
 * it. Each ad that reaches a slot is reported here instead: once to Ad Demo's table (the
 * `ads:prebid` log) and once to the backend stats. Every slot reaches `renderDirect` at most
 * once per auction, so this runs once per slot per auction.
 */
export function reportWin(winner) {
	const payload = winPayload(winner);
	// Ad Demo keys its rows by bidder, so the log entry has no `adapter`
	logAdEvent("hb:bidWon", {
		adUnitCode: payload.adUnitCode,
		bidder: payload.bidder,
		cpm: payload.cpm,
		currency: payload.cur,
		auctionId: winner.auctionId,
		source: "adtell-render",
	});
	try {
		window.__analytics?.bidWon?.(payload);
	} catch {
		// Reporting must never break the ad on the page
	}
}
