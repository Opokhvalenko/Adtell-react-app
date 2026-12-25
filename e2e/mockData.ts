import type { Request } from "@playwright/test";
import type { RawFeedResponse } from "../src/types/feed";

/** Mock answers for the backend. Typed against the app's own response types where it has them. */

export const USER = { id: "u-e2e", email: "demo@adtell.test" } as const;

/**
 * The one outside host the mocks answer: story pictures (`image` in the feed). Any other
 * outside host is still a violation, so a picture the test did not expect fails it.
 */
export const STORY_IMAGE_ORIGIN = "https://img.example";

/** A 1×1 PNG, the body of every mocked story picture. */
export const PNG_1X1 = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);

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
			image: `${STORY_IMAGE_ORIGIN}/1.png`,
		},
		{
			id: "e2e-2",
			title: UNICODE_TITLE,
			link: "https://news.example/2",
			pubDate: "2026-12-08T09:00:00Z",
			content: null,
			image: null,
		},
		{
			id: "e2e-3",
			title: "A story with no date and no content",
			link: "https://news.example/3",
		},
	],
};

/** The count line of the full mock feed. */
export const FULL_COUNT = `${(FEED.items ?? []).length} stories`;

/** The feed page's own code chunk, built by Vite as `Feed-<hash>.js`. */
export const FEED_CHUNK = /\/assets\/Feed-[\w-]+\.js$/;

export const EMPTY_FEED: RawFeedResponse = { items: [], cursor: null };

/** What the own ad server answers for `/api/bid` when it has a direct-sold ad. */
export const OWN_AD = {
	adm: "<b>Own e2e ad</b>",
	w: 300,
	h: 250,
	cpm: 5,
	lineItemId: "li-e2e",
} as const;

/** Ad slot ids as in `placements.ts`; importing it here needs the app's global types. */
export const TOP_SLOT_ID = "ad-top-adtelligent";
export const INLINE_SLOT_ID = "ad-mobile-bidmatic";
/** The 300×250 beside the page on wide screens and on Ad Demo. */
export const RIGHT_SLOT_ID = "ad-right-bidmatic";
/** Longer than the own ad server's 2 s limit plus the auction's end, well inside a test. */
export const AD_WAIT_MS = 10_000;
/** Enough stories for the in-feed slot (`IN_FEED_AD_AFTER` in Feed is 6). */
export const AD_FEED_STORY_COUNT = 12;

/** Feed stories titled «Story number N», with ids `<prefix>-N`. */
export function numberedStories(prefix: string, count = AD_FEED_STORY_COUNT) {
	return Array.from({ length: count }, (_, i) => ({
		id: `${prefix}-${i}`,
		title: `Story number ${i}`,
		link: `https://news.example/${prefix}-${i}`,
		pubDate: "2026-12-08T10:00:00Z",
		content: null,
	}));
}

/** The own ad server's ad at the size the slot asks for (`?size=WxH`). */
export function ownAdAtAskedSize(request: Request) {
	const [w, h] = (new URL(request.url()).searchParams.get("size") ?? "")
		.split("x")
		.map(Number);
	return {
		status: 200,
		body: { ...OWN_AD, w: w || OWN_AD.w, h: h || OWN_AD.h },
	};
}

export const AUDIENCE_SUMMARY = {
	from: "2026-12-03",
	to: "2026-12-09",
	pageViews: 1200,
	auctions: 800,
	bids: 640,
	wins: 320,
} as const;
