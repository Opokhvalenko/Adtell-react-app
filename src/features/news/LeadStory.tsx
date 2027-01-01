import { cn } from "@/lib/cn";
import { splitStoryTag } from "@/lib/storyTag";
import type { FeedItem } from "@/types/feed";
import { FEED_TEXT } from "./feedText";
import { StoryImage } from "./StoryImage";
import { StoryLink } from "./StoryLink";
import { StoryMeta, StoryStats } from "./StoryMeta";

/**
 * From lg the picture and the text stand side by side. Shared with the skeleton; the picture
 * stays at the top, so a text taller than it does not push it down when the story arrives.
 */
export const LEAD_COLUMNS = "lg:grid lg:grid-cols-2 lg:items-start lg:gap-6";

/**
 * The top story of the feed, as a card. A story without a picture gets no box for one; a picture
 * that fails to load keeps its box, because removing it then would move the page.
 */
export function LeadStory({ item }: { item: FeedItem }) {
	const { tag, title } = splitStoryTag(item.title);
	return (
		<article
			className={cn(
				"group relative rounded-card border border-border bg-surface p-5 transition-colors duration-150 hover:border-accent sm:p-6",
				item.image && LEAD_COLUMNS,
			)}
		>
			{item.image && (
				<StoryImage id={item.id} url={item.image} variant="lead" />
			)}
			<div className={cn(item.image && "mt-4 lg:mt-0 lg:self-center")}>
				<p className="mb-3 text-xs font-medium uppercase tracking-wider text-accent">
					{FEED_TEXT.topStory}
				</p>
				<StoryMeta item={item} tag={tag} />
				<h2
					className={cn(
						"mt-2 break-words text-2xl font-semibold leading-tight tracking-tight text-fg sm:text-3xl",
						// Beside a picture the title has only half of the card
						item.image && "lg:text-balance lg:text-2xl",
					)}
					title={item.title}
				>
					{title}
				</h2>
				{item.excerpt && (
					<p
						className={cn(
							"mt-3 line-clamp-3 break-words text-base leading-relaxed text-muted",
							// The text has the whole card: its lines would be too long to read
							!item.image && "max-w-2xl",
						)}
					>
						{item.excerpt}
					</p>
				)}
				<div className="mt-4 flex items-center justify-between gap-4">
					<StoryStats item={item} />
					<StoryLink item={item} />
				</div>
			</div>
		</article>
	);
}
