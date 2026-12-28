import { splitStoryTag } from "@/lib/storyTag";
import type { FeedItem } from "@/types/feed";
import { StoryImage } from "./StoryImage";
import { StoryLink } from "./StoryLink";
import { StoryMeta, StoryStats } from "./StoryMeta";

/** One story as a row of a list. */
export function StoryRow({ item }: { item: FeedItem }) {
	const { tag, title } = splitStoryTag(item.title);
	return (
		<article className="group relative -mx-4 flex items-start gap-4 rounded-card px-4 py-4 transition-colors duration-150 hover:bg-surface sm:-mx-5 sm:px-5">
			<div className="min-w-0 flex-1">
				<StoryMeta item={item} tag={tag} />
				<h2
					className="mt-1.5 line-clamp-2 break-words text-base font-semibold leading-snug text-fg"
					title={item.title}
				>
					{title}
				</h2>
				{item.excerpt && (
					<p className="mt-1 line-clamp-2 break-words text-sm leading-relaxed text-muted">
						{item.excerpt}
					</p>
				)}
				<div className="mt-2 flex items-center justify-between gap-4">
					<StoryStats item={item} />
					<StoryLink item={item} />
				</div>
			</div>
			<StoryImage url={item.image} variant="row" />
		</article>
	);
}
