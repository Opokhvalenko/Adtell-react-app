import { Inbox, RefreshCw } from "lucide-react";
import { Fragment } from "react";
import AdSlot from "@/components/ads/AdSlot";
import {
	INLINE_SLOT_ID,
	RECTANGLE_SIZES,
	SIDEBARS_QUERY,
} from "@/components/ads/placements";
import { Button } from "@/components/ui/Button";
import { useAuctionForSlots } from "@/lib/ads/boot";
import { formatAbsoluteDate, isTooFarAhead, parseDate } from "@/lib/format";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useRetryFocus } from "@/lib/useRetryFocus";
import type { FeedItem } from "@/types/feed";
import { FeedError } from "./FeedError";
import { FeedHeader } from "./FeedHeader";
import { FeedSkeleton } from "./FeedSkeleton";
import { FEED_TEXT } from "./feedText";
import { LeadStory } from "./LeadStory";
import { StoryRow } from "./StoryRow";
import { useFeed } from "./useFeed";

/** "1 story", "20 stories". */
export const storyCount = (n: number) =>
	`${n} ${n === 1 ? "story" : "stories"}`;

/** On narrow screens the one inline ad sits after this many stories, or after a shorter feed. */
const IN_FEED_AD_AFTER = 6;
/** Below ad-fit the 300×250 needs the page gutters (index.css). */
const AD_ROW = "flex justify-center py-6 max-ad-fit:-mx-4";
const IN_FEED_AD = (
	<AdSlot id={INLINE_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
);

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

export default function Feed() {
	const query = useFeed();
	const { items, title, isPending, isError, refetch } = query;
	const { titleRef, showError, retrying, error, retry } = useRetryFocus(query);
	const paused = query.fetchStatus === "paused";
	const narrow = !useMediaQuery(SIDEBARS_QUERY);
	// The in-feed slot mounts only after the stories arrive (after the shell's own auction)
	const hasAd = narrow && !isPending && !isError;
	const adInList = hasAd && items.length >= IN_FEED_AD_AFTER;
	const adAfterList = hasAd && !adInList;
	// The place is part of the key: a slot that moves is a new, empty box and needs an auction
	useAuctionForSlots(
		hasAd ? `${INLINE_SLOT_ID} ${adInList ? "in" : "after"} the list` : "",
	);

	// isError too: a refresh that failed shows the error even with older stories in memory
	if (showError || isError) {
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
	const latest = newestDate(items);

	// One section and header for loading, loaded and empty: the intro link in it stays the same
	// element when the stories arrive, so a keyboard user who is on it keeps their place
	return (
		<section className="max-w-3xl">
			<FeedHeader
				titleRef={titleRef}
				// isPending, not isLoading: a first load waiting offline is paused, not fetching,
				// and must still show the skeleton rather than an empty feed
				pending={isPending}
				paused={paused}
				label={title}
				count={`${storyCount(items.length)}${latest ? ` · ${FEED_TEXT.latest} ${latest}` : ""}`}
			/>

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
					<LeadStory item={lead} />
					<ul className="mt-6 divide-y divide-border">
						{rest.map((item, index) => (
							<Fragment key={item.id}>
								<li>
									<StoryRow item={item} />
								</li>
								{/* The lead is the first story, rest[0] the second */}
								{adInList && index + 2 === IN_FEED_AD_AFTER && (
									<li className={AD_ROW}>{IN_FEED_AD}</li>
								)}
							</Fragment>
						))}
					</ul>
				</>
			)}
			{/* Outside the branches above: an empty feed that gets a few stories keeps its ad */}
			{adAfterList && <div className={AD_ROW}>{IN_FEED_AD}</div>}
		</section>
	);
}
