import { ExternalLink } from "lucide-react";
import { formatArticleDate, parseDate } from "@/lib/format";
import type { FeedItem } from "@/types/feed";
import { ARTICLE_TEXT } from "./articleText";
import { StoryStats } from "./StoryMeta";

/**
 * Under the story's title: date, points, comments and the discussion. All of it comes from the
 * feed, which can answer after the story, so both rows keep their height while they are empty.
 */
export function ArticleMeta({
	item,
	storyUrl,
}: {
	/** Missing while the feed loads and when the story is no longer in it. */
	item: FeedItem | undefined;
	storyUrl: string | undefined;
}) {
	// Some stories are their own discussion: «Open original» already leads there
	const discussionUrl =
		item?.discussionUrl === storyUrl ? null : item?.discussionUrl;
	return (
		<div
			data-testid="story-line"
			className="mt-4 flex flex-col gap-1 text-xs text-muted sm:flex-row sm:items-center sm:gap-3"
		>
			<div className="flex min-h-5 items-center gap-3">
				{item && (
					<>
						<time dateTime={parseDate(item.date)?.toISOString()}>
							{formatArticleDate(item.date)}
						</time>
						<StoryStats item={item} />
					</>
				)}
			</div>
			<div className="flex min-h-5 items-center pointer-coarse:min-h-11">
				{discussionUrl && (
					<a
						href={discussionUrl}
						rel="noopener noreferrer"
						target="_blank"
						className="inline-flex items-center gap-1 rounded-control font-medium pointer-coarse:min-h-11 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
					>
						{ARTICLE_TEXT.discussion}
						<ExternalLink aria-hidden="true" className="size-3.5" />
					</a>
				)}
			</div>
		</div>
	);
}
