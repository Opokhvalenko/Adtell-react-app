import { bidderName, OWN_AD_SERVER_BIDDER, slotName } from "./auctionNames";

/** One entry of the ad modules' log (`modules/adsLog.js`); any script can send one. */
export interface AuctionEvent {
	ts: number;
	type: string;
	payload: unknown;
}

/** The clock of the rest of the site: 24 hours. */
const TIME_LOCALE = "en-GB";

/** "20:56:31" */
export function eventTime(ts: number): string {
	return new Date(ts).toLocaleTimeString(TIME_LOCALE);
}

/** The ad modules put this before the names of Prebid's events and of their own. */
const EVENT_PREFIX = "hb:";

export function field(value: unknown, key: string): unknown {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)[key]
		: undefined;
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Prebid's default currency; an event without one (or with "") is in it. */
const DEFAULT_CURRENCY = "USD";

export function currencyOf(value: unknown): string {
	return text(value) ?? DEFAULT_CURRENCY;
}

export function list(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function bidder(source: unknown): string {
	const code =
		text(field(source, "bidder")) ?? text(field(source, "bidderCode"));
	if (!code) return "A bidder";
	return code === OWN_AD_SERVER_BIDDER
		? `An ${bidderName(code)}`
		: bidderName(code);
}

/** "the banner", "the 300×250 box"; an unknown slot keeps its code. */
function slotWords(code: unknown): string {
	const known = text(code);
	if (!known) return "a slot";
	const name = slotName(known);
	return name === known
		? known
		: `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

/** Each slot once; "a slot" when the event names none. */
function slotsWords(codes: unknown[]): string {
	const names = [...new Set(codes.map(slotWords))];
	return names.length > 0 ? names.join(" and ") : slotWords(null);
}

const slotOf = (source: unknown) => slotWords(field(source, "adUnitCode"));

/** "5.00 USD" as in the bids table; null when the event has no price. */
function price(payload: unknown): string | null {
	const cpm = field(payload, "cpm");
	if (typeof cpm !== "number" || !Number.isFinite(cpm)) return null;
	return `${cpm.toFixed(2)} ${currencyOf(field(payload, "currency"))}`;
}

function winnersSlots(payload: unknown): string {
	return slotsWords(
		list(field(payload, "winners")).map((w) => field(w, "adUnitCode")),
	);
}

function timedOut(payload: unknown): string {
	const names = [...new Set(list(payload).map(bidder))];
	return `${names.length > 0 ? names.join(" and ") : bidder(null)} did not answer in time`;
}

// A Map, not an object: names come from page events, and "constructor" must not hit the prototype
const EVENT_WORDS: ReadonlyMap<string, (payload: unknown) => string> = new Map<
	string,
	(payload: unknown) => string
>([
	["addAdUnits", () => "Slots ready for the auction"],
	["beforeRequestBids", () => "Preparing to ask the bidders"],
	["requestBids", () => "Asking the bidders"],
	["auctionInit", () => "Auction started"],
	["bidRequested", (p) => `${bidder(p)} was asked for a bid`],
	[
		"bidResponse",
		(p) => `${bidder(p)} bid ${price(p) ?? "without a price"} for ${slotOf(p)}`,
	],
	["noBid", (p) => `${bidder(p)} did not bid for ${slotOf(p)}`],
	["bidTimeout", timedOut],
	["bidderDone", (p) => `${bidder(p)} finished`],
	[
		"bidderError",
		// Prebid sends it for a timeout and a blocked request too, so nobody may have answered
		(p) => `${bidder(field(p, "bidderRequest"))}: the request failed`,
	],
	["setTargeting", () => "Bid details passed to the ad server"],
	["auctionEnd", () => "Auction ended"],
	["bidsBackHandler", (p) => `Winner chosen for ${winnersSlots(p)}`],
	["bidsBackHandler:late", (p) => `Late winner chosen for ${winnersSlots(p)}`],
	[
		"bidsBackHandler:none",
		(p) => `No ad for ${slotsWords(list(field(p, "adUnitCodes")))}`,
	],
	[
		"directSold:shown",
		(p) =>
			`An AdTell ad was put in ${slotsWords(list(field(p, "adUnitCodes")))}`,
	],
	[
		"bidWon",
		(p) => {
			const paid = price(p);
			return `${bidder(p)} won ${slotOf(p)}${paid ? ` with ${paid}` : ""}`;
		},
	],
	["adRenderSucceeded", (p) => `Ad shown in ${slotOf(field(p, "bid"))}`],
	["adRenderFailed", (p) => `Ad failed to show in ${slotOf(field(p, "bid"))}`],
	// Also one slot that could not be drawn while the others were
	["auctionError", () => "An error in the auction"],
]);

/** One line for people about an event; an event without its own words shows its name. */
export function describeEvent({ type, payload }: AuctionEvent): string {
	// Typed, but not checked: any script can send an event
	if (!text(type)) return "Unknown event";
	const name = type.startsWith(EVENT_PREFIX)
		? type.slice(EVENT_PREFIX.length)
		: type;
	return EVENT_WORDS.get(name)?.(payload) ?? type;
}
