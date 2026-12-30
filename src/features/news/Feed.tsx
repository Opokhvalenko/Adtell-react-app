import { Inbox, RefreshCw } from "lucide-react";
import AdSlot from "@/components/ads/AdSlot";
import {
	INLINE_SLOT_ID,
	RECTANGLE_SIZES,
	SIDEBARS_QUERY,
} from "@/components/ads/placements";
import { Button } from "@/components/ui/Button";
import { useAuctionForSlots } from "@/lib/ads/boot";
import { cn } from "@/lib/cn";
import { formatAbsoluteDate, isTooFarAhead, parseDate } from "@/lib/format";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useRetryFocus } from "@/lib/useRetryFocus";
import type { FeedItem } from "@/types/feed";
import { FeedError } from "./FeedError";
import { FeedHeader } from "./FeedHeader";
import { FeedSkeleton } from "./FeedSkeleton";
import { FEED_TEXT } from "./feedText";
import { LeadStory } from "./LeadStory";
import { RefreshFailed } from "./RefreshFailed";
import { StoryRow } from "./StoryRow";
import { useFeed } from "./useFeed";
import { useStoryFocus } from "./useStoryFocus";

/** "1 story", "20 stories". */
export const storyCount = (n: number) =>
	`${n} ${n === 1 ? "story" : "stories"}`;

/** On narrow screens the one inline ad sits after this many stories, or after a shorter feed. */
const IN_FEED_AD_AFTER = 6;
/** The first story is the lead, the others are rows. */
const ROWS_ABOVE_AD = IN_FEED_AD_AFTER - 1;
/** Below ad-fit the 300×250 needs the page gutters (index.css). */
const AD_ROW = "flex justify-center py-6 max-ad-fit:-mx-4";
/** The same line as between two rows. */
const TOP_LINE = "border-t border-border";

/**
 * The newest story date: shows honestly how fresh the feed is. It is not when the feed was
 * refreshed (the API does not say), and a date too far ahead is a bad value, not the newest.
 */
function newestDate(items: FeedItem[]): string | null {
	let newest: { date: Date; value: string } | null = null;
	for (const item of items) {
		const date = parseDate(item.date);
		if (!date || !item.date || isTooFarAhead(date)) continue;
		if (!newest || date > newest.date) newest = { date, value: item.date };
	}
	// The raw value, so a day with no time stays a day
	return newest ? formatAbsoluteDate(newest.value) : null;
}

function StoryList({
	items,
	className,
}: {
	items: FeedItem[];
	className: string;
}) {
	return (
		<ul className={cn("divide-y divide-border", className)}>
			{items.map((item) => (
				<li key={item.id}>
					<StoryRow item={item} />
				</li>
			))}
		</ul>
	);
}

export default function Feed() {
	const query = useFeed();
	const { items, title, isPending, refetch } = query;
	const loaded = query.data !== undefined;
	const { titleRef, showError, retrying, error, retry } = useRetryFocus(query);
	const storyFocus = useStoryFocus(titleRef);
	const paused = query.fetchStatus === "paused";
	const narrow = !useMediaQuery(SIDEBARS_QUERY);
	// The in-feed slot mounts only after the stories arrive (after the shell's own auction)
	const hasAd = narrow && loaded;
	useAuctionForSlots(hasAd ? INLINE_SLOT_ID : "");

	// Only with nothing to show: a refresh that failed keeps the stories it had
	if (showError && !loaded) {
		return (
			<FeedError
				error={error}
				retrying={retrying}
				paused={paused}
				onRetry={retry}
			/>
		);
	}

	const [lead, ...rest] = items;
	const below = rest.slice(ROWS_ABOVE_AD);
	const latest = newestDate(items);

	// One section and header for loading, loaded and empty: the intro link in it stays the same
	// element when the stories arrive, so a keyboard user who is on it keeps their place
	return (
		<section className="max-w-3xl" {...storyFocus}>
			<FeedHeader
				titleRef={titleRef}
				// isPending, not isLoading: a first load waiting offline is paused, not fetching,
				// and must still show the skeleton rather than an empty feed
				pending={isPending}
				paused={paused}
				label={title}
				count={`${storyCount(items.length)}${latest ? ` · ${FEED_TEXT.latest} ${latest}` : ""}`}
			/>
			{/* The error stays on the query until a refresh succeeds */}
			{query.error && (
				<RefreshFailed
					fetchStatus={query.fetchStatus}
					onRetry={retry}
					titleRef={titleRef}
				/>
			)}

			{isPending ? (
				<FeedSkeleton />
			) : !lead ? (
				<div className="py-16 text-center">
					<span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-surface-2">
						<Inbox aria-hidden="true" className="size-5 text-muted" />
					</span>
					<h2 className="mb-1 text-base font-semibold text-fg">
						{FEED_TEXT.emptyTitle}
					</h2>
					<p className="mb-5 text-sm text-muted">{FEED_TEXT.emptyBody}</p>
					<Button onClick={() => refetch()}>
						<RefreshCw aria-hidden="true" className="size-4" />
						{FEED_TEXT.refresh}
					</Button>
				</div>
			) : (
				<>
					{/* By key: a new top story is a new card, or it would take the focus of the one before */}
					<LeadStory key={lead.id} item={lead} />
					<StoryList items={rest.slice(0, ROWS_ABOVE_AD)} className="mt-6" />
				</>
			)}
			{/* Not inside the list or a branch: whatever a refresh changes, this stays the same
			    element in the same place, and its frame keeps the ad */}
			{hasAd && (
				<div className={cn(AD_ROW, below.length > 0 && TOP_LINE)}>
					<AdSlot id={INLINE_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
				</div>
			)}
			{below.length > 0 && <StoryList items={below} className={TOP_LINE} />}
		</section>
	);
}
