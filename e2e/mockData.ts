import type { RawFeedResponse } from "../src/types/feed";

/** Mock answers for the backend. Typed against the app's own response types where it has them. */

export const USER = { id: "u-e2e", email: "demo@adtell.test" } as const;

export const UNICODE_TITLE = "Ünïcødé 广告 — «новини» 🚀";

export const FEED: RawFeedResponse = {
	title: "Hacker News",
	cursor: null,
	items: [
		{
			id: "e2e-1",
			title: "First story about browsers",
			link: "https://news.example/1",
			pubDate: "2026-12-08T10:00:00Z",
			content: "<p>Points: 120</p><p># Comments: 45</p>",
		},
		{
			id: "e2e-2",
			title: UNICODE_TITLE,
			link: "https://news.example/2",
			pubDate: "2026-12-08T09:00:00Z",
			content: null,
		},
		{
			id: "e2e-3",
			title: "A story with no date and no content",
			link: "https://news.example/3",
		},
	],
};

export const EMPTY_FEED: RawFeedResponse = { items: [], cursor: null };

/** What the own ad server answers for `/api/bid` when it has a direct-sold ad. */
export const OWN_AD = {
	adm: "<b>Own e2e ad</b>",
	w: 300,
	h: 250,
	cpm: 5,
	lineItemId: "li-e2e",
} as const;

export const AUDIENCE_SUMMARY = {
	from: "2026-11-09",
	to: "2026-12-09",
	pageViews: 1200,
	auctions: 800,
	bids: 640,
	wins: 320,
} as const;
