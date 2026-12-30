import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { historyIndex } from "@/lib/historyIndex";
import type { FeedItem } from "@/types/feed";
import { readFeedEntry } from "./feedSteps";
import { FEED_TEXT } from "./feedText";

const LINK_OVERLAY =
	"inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors duration-150 group-hover:text-accent after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent";

/**
 * Where the feed is in the tab's history, for «Back to feed» of the story: this entry on the feed,
 * and on a story what it was opened with.
 */
function useFeedEntry(): number | null {
	const { pathname, key, state } = useLocation();
	// Read once per entry: while the story's code loads, the feed is still on screen and can be drawn
	// and pressed again, but the browser is already at the story's entry
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the entry
	return useMemo(
		() => (pathname === "/" ? historyIndex() : readFeedEntry(state)),
		[pathname, key, state],
	);
}

/** The link covers the whole story, so it is one target and one tab stop. */
export function StoryLink({ item }: { item: FeedItem }) {
	const feedEntry = useFeedEntry();
	return (
		<Link
			to={`/news/${item.id}`}
			state={{ url: item.link, title: item.title, feedEntry }}
			aria-label={`${FEED_TEXT.readMore}: ${item.title}`}
			className={LINK_OVERLAY}
		>
			{FEED_TEXT.readMore}
			{/* SEO tools read the link's own text, not aria-label; aria-label keeps the spoken name */}
			<span className="sr-only">{`: ${item.title}`}</span>
			<ArrowRight aria-hidden="true" className="size-3.5" />
		</Link>
	);
}
