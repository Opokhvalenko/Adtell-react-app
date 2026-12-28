import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { FeedItem } from "@/types/feed";
import { FEED_TEXT } from "./feedText";

const LINK_OVERLAY =
	"inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors duration-150 group-hover:text-accent after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent";

/** The link covers the whole story, so it is one target and one tab stop. */
export function StoryLink({ item }: { item: FeedItem }) {
	return (
		<Link
			to={`/news/${item.id}`}
			state={{ url: item.link, title: item.title }}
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
