/** Every visible text of the Ads debug page (`/ads/debug`, dev only). */
export const ADS_DEBUG_TEXT = {
	title: "Ad events (Prebid & GPT)",
	total: (n: number): string => `${n} total`,
	prebidCount: (n: number): string => `prebid: ${n}`,
	gptCount: (n: number): string => `gpt: ${n}`,

	/** Shown when «Request & display» or «Refresh bids» fails (Prebid did not load or answer). */
	runFailed: "The ad module did not answer. Reload the page to try again.",
	request: "Request & display",
	requesting: "Requesting…",
	refresh: "Refresh bids",
	refreshing: "Refreshing…",

	liveOn: "Live: on",
	livePaused: "Live: paused",
	liveTitle: "Pause or resume live events",
	clear: "Clear",
	copyAll: "Copy JSON",
	copyAllTitle: "Copy the shown events as JSON",
	export: "Export",
	exportTitle: "Download the shown events as JSON",

	prebid: "Prebid",
	gpt: "GPT",
	filterLabel: "Filter by event type",
	filterPlaceholder: "Filter by type…",
	limit: "Limit",

	// One sentence in three parts: the middle one is shown as code
	emptyLead: "No events yet. In GAM-only mode, check ",
	emptyHint: "gpt:slotRenderEnded",
	emptyEnd: ".",
	noMatch: "No events match the filter.",

	copyPayload: (type: string): string => `Copy payload of ${type}`,
	show: "Show",
	hide: "Hide",
	showPayload: (type: string): string => `Show payload of ${type}`,
	hidePayload: (type: string): string => `Hide payload of ${type}`,
} as const;

/** How many events the page keeps; the newest stay. */
export const ADS_DEBUG_LIMITS = [100, 250, 500, 1000] as const;
export type AdsDebugLimit = (typeof ADS_DEBUG_LIMITS)[number];
export const DEFAULT_LIMIT: AdsDebugLimit = 500;

/** Exported file: `ads-events-<ms>.json`. */
export const exportFileName = (now: number): string => `ads-events-${now}.json`;
