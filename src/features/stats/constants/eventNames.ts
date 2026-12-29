import { OWN_AD_SERVER_ADAPTER, PREBID_ADAPTER } from "@/config/analytics";
import type { GroupKey } from "../types";
import { PRICE_CURRENCY } from "./metrics";

/** What a cell shows when the backend sends an empty group value (a page view has no adapter). */
export const NO_VALUE = "—";

// A Map, not an object: names come from stored events, and "constructor" must not hit the prototype
const EVENT_LABELS: ReadonlyMap<string, string> = new Map([
	["pageLoad", "Page view"],
	["adModuleLoad", "Ad module loaded"],
	["auctionInit", "Auction started"],
	["auctionEnd", "Auction ended"],
	["bidRequested", "Bid requested"],
	["bidResponse", "Bid received"],
	["noBid", "No bid"],
	["bidderDone", "Bidder finished"],
	["bidderError", "Bidder error"],
	["bidTimeout", "Bid timed out"],
	["setTargeting", "Targeting set"],
	["bidWon", "Bid won"],
	["adRenderSucceeded", "Ad shown"],
	["adRenderFailed", "Ad failed to show"],
]);

const ADAPTER_LABELS: ReadonlyMap<string, string> = new Map([
	[PREBID_ADAPTER, "Prebid"],
	// The same wording Ad Demo uses for this bidder
	[OWN_AD_SERVER_ADAPTER, "AdTell ad"],
]);

export const GROUP_LABELS: Record<GroupKey, string> = {
	day: "Day",
	hour: "Hour",
	event: "Event",
	adapter: "Adapter",
	creativeId: "Creative ID",
	cpm: "CPM",
};

/** Column headers: stored days and hours are in UTC, a price has its currency. */
export const GROUP_HEADERS: Record<GroupKey, string> = {
	...GROUP_LABELS,
	day: `${GROUP_LABELS.day} (UTC)`,
	hour: `${GROUP_LABELS.hour} (UTC)`,
	cpm: `${GROUP_LABELS.cpm}, ${PRICE_CURRENCY}`,
};

/** The raw names that have a label; the drift test compares them with what the page sends. */
export const LABELLED_EVENTS: readonly string[] = [...EVENT_LABELS.keys()];
/** The adapters a filter can name. */
export const LABELLED_ADAPTERS: readonly string[] = [...ADAPTER_LABELS.keys()];

function label(labels: ReadonlyMap<string, string>, raw: string): string {
	if (raw === "") return NO_VALUE;
	return labels.get(raw) ?? raw;
}

/** A stored event's human name; an unknown name shows as it is. */
export function eventLabel(raw: string): string {
	return label(EVENT_LABELS, raw);
}

/** Who reported the event, in words; an unknown adapter shows as it is. */
export function adapterLabel(raw: string): string {
	return label(ADAPTER_LABELS, raw);
}
