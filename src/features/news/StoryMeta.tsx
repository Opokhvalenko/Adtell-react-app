import { ArrowUp, MessageSquare } from "lucide-react";
import { Fragment } from "react";
import { formatArticleDate, parseDate, sourceName } from "@/lib/format";
import { sourceHue } from "@/lib/sourceHue";
import type { FeedItem } from "@/types/feed";
import { FEED_TEXT } from "./feedText";

/** Source, time and tag of one story. */
export function StoryMeta({
	item,
	tag,
}: {
	item: FeedItem;
	tag: string | null;
}) {
	const source = sourceName(item.link);
	const date = parseDate(item.date);
	return (
		// On a phone a long site name is shown whole: the time, then the name itself, goes to a new line
		<p className="flex min-w-0 items-center gap-1.5 text-xs text-muted max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-0.5">
			{source && (
				<span className="flex min-w-0 items-center gap-1.5">
					<span
						aria-hidden="true"
						// The colour is picked per domain at runtime, so it cannot be a class
						style={{ backgroundColor: sourceHue(source) }}
						className="flex size-4 shrink-0 items-center justify-center rounded-sm font-semibold uppercase text-white"
					>
						{Array.from(source)[0]}
					</span>
					<span className="min-w-0 break-words font-medium text-fg sm:truncate">
						{source.split(".").map((part, i) => (
							// A long name breaks after a dot first, inside a word only when it must
							// biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed name
							<Fragment key={i}>
								{i > 0 && (
									<>
										.<wbr />
									</>
								)}
								{part}
							</Fragment>
						))}
					</span>
					{/* Not on a phone: it would stay alone at the end of the line when the time moves down */}
					<span aria-hidden="true" className="max-sm:hidden">
						·
					</span>
				</span>
			)}
			<time dateTime={date?.toISOString()} className="shrink-0">
				{formatArticleDate(item.date)}
			</time>
			{tag && (
				<span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-ink sm:ml-1">
					{tag}
				</span>
			)}
		</p>
	);
}

/** Points and comments: Hacker News stories have them, others may not. */
export function StoryStats({ item }: { item: FeedItem }) {
	if (item.points === null && item.comments === null) return null;
	return (
		<span className="flex items-center gap-3 text-xs tabular-nums text-muted">
			{item.points !== null && (
				<span className="inline-flex items-center gap-1">
					<ArrowUp aria-hidden="true" className="size-3.5" />
					{item.points}
					<span className="sr-only"> {FEED_TEXT.points}</span>
				</span>
			)}
			{item.comments !== null && (
				<span className="inline-flex items-center gap-1">
					<MessageSquare aria-hidden="true" className="size-3.5" />
					{item.comments}
					<span className="sr-only"> {FEED_TEXT.comments}</span>
				</span>
			)}
		</span>
	);
}
