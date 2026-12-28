import { splitStoryTag } from "@/lib/storyTag";
import type { FeedItem } from "@/types/feed";
import { FEED_TEXT } from "./feedText";
import { StoryImage } from "./StoryImage";
import { StoryLink } from "./StoryLink";
import { StoryMeta, StoryStats } from "./StoryMeta";

/** The top story of the feed, as a card. */
export function LeadStory({ item }: { item: FeedItem }) {
	const { tag, title } = splitStoryTag(item.title);
	return (
		<article className="group relative rounded-card border border-border bg-surface p-5 transition-colors duration-150 hover:border-accent sm:p-6">
			<StoryImage url={item.image} variant="lead" />
			<p className="mb-3 mt-4 text-xs font-medium uppercase tracking-wider text-accent">
				{FEED_TEXT.topStory}
			</p>
			<StoryMeta item={item} tag={tag} />
			<h2
				className="mt-2 break-words text-2xl font-semibold leading-tight tracking-tight text-fg sm:text-3xl"
				title={item.title}
			>
				{title}
			</h2>
			{item.excerpt && (
				<p className="mt-3 line-clamp-3 break-words text-base leading-relaxed text-muted">
					{item.excerpt}
				</p>
			)}
			<div className="mt-4 flex items-center justify-between gap-4">
				<StoryStats item={item} />
				<StoryLink item={item} />
			</div>
		</article>
	);
}
