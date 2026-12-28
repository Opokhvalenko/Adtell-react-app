import { useId } from "react";
import type { FeedItem } from "@/types/feed";
import { BackLink } from "./ArticleParts";
import { ARTICLE_TEXT } from "./articleText";
import { pickNextStories } from "./pickNextStories";
import { StoryRow } from "./StoryRow";

/** The end of a story: a few more to read and the way back. Nothing without other stories. */
export function NextStories({ items, id }: { items: FeedItem[]; id: string }) {
	const titleId = useId();
	const stories = pickNextStories(items, id);
	if (stories.length === 0) return null;
	return (
		<section
			aria-labelledby={titleId}
			className="mt-10 border-t border-border pt-8"
		>
			<h2 id={titleId} className="text-xl font-semibold tracking-tight text-fg">
				{ARTICLE_TEXT.next}
			</h2>
			<ul className="mb-4 mt-2 divide-y divide-border">
				{stories.map((item) => (
					<li key={item.id}>
						<StoryRow item={item} heading="h3" />
					</li>
				))}
			</ul>
			<BackLink />
		</section>
	);
}
