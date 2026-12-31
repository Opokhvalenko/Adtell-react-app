import { splitStoryTag } from "@/lib/storyTag";
import type { FeedItem } from "@/types/feed";
import { StoryImage } from "./StoryImage";
import { StoryLink } from "./StoryLink";
import { StoryMeta, StoryStats } from "./StoryMeta";

/** One story as a row of a list. */
export function StoryRow({
	item,
	heading: Heading = "h2",
}: {
	item: FeedItem;
	/** One level below the heading of the list it is in. */
	heading?: "h2" | "h3";
}) {
	const { tag, title } = splitStoryTag(item.title);
	return (
		<article className="group relative -mx-4 flex items-start gap-4 rounded-card px-4 py-4 transition-colors duration-150 hover:bg-surface sm:-mx-5 sm:px-5">
			<div className="min-w-0 flex-1">
				<StoryMeta item={item} tag={tag} />
				<Heading
					// The longest title of Hacker News (80 characters) needs five lines beside the picture at 320 px
					className="mt-1.5 line-clamp-5 break-words text-base font-semibold leading-snug text-fg sm:line-clamp-2"
					title={item.title}
				>
					{title}
				</Heading>
				{item.excerpt && (
					<p className="mt-1 line-clamp-2 max-w-xl break-words text-sm leading-relaxed text-muted">
						{item.excerpt}
					</p>
				)}
				<div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
					<StoryStats item={item} />
					<StoryLink item={item} />
				</div>
			</div>
			<StoryImage id={item.id} url={item.image} variant="row" />
		</article>
	);
}
