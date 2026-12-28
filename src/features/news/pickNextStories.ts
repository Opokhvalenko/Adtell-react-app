import type { FeedItem } from "@/types/feed";

const NEXT_COUNT = 3;

/**
 * What to read after story `id`: the stories that follow it in the feed, going on from the top at
 * its end. A story that is no longer in the feed is followed by the feed's first ones.
 */
export function pickNextStories(items: FeedItem[], id: string): FeedItem[] {
	const after = items.findIndex((item) => item.id === id) + 1;
	return [...items.slice(after), ...items.slice(0, after)]
		.filter((item) => item.id !== id)
		.slice(0, NEXT_COUNT);
}
