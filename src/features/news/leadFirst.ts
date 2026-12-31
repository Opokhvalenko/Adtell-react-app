import { isTooFarAhead, parseDate } from "@/lib/format";
import type { FeedItem, FeedResponse } from "@/types/feed";

/** The top story is chosen from this many first stories. */
const LEAD_CANDIDATES = 5;

/**
 * The newest story, the earlier in the list of two equal ones. A date too far ahead is a bad
 * value, not the newest. `null` when no story has a usable date.
 */
export function newestStory(items: readonly FeedItem[]): FeedItem | null {
	let newest: { item: FeedItem; date: Date } | null = null;
	for (const item of items) {
		const date = parseDate(item.date);
		if (!date || isTooFarAhead(date)) continue;
		if (!newest || date > newest.date) newest = { item, date };
	}
	return newest?.item ?? null;
}

/**
 * The feed with its top story first: the newest of the first five that has a picture or a summary,
 * so the big card is not almost empty. With none of them the order stays. The others keep theirs.
 */
export function leadFirst(feed: FeedResponse): FeedResponse {
	const rich = feed.items
		.slice(0, LEAD_CANDIDATES)
		.filter((item) => item.image || item.excerpt);
	const lead = newestStory(rich) ?? rich[0];
	if (!lead || lead === feed.items[0]) return feed;
	return {
		...feed,
		items: [lead, ...feed.items.filter((item) => item !== lead)],
	};
}
