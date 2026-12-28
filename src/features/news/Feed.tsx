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

/** On narrow screens the one inline ad sits after this many stories. */
const IN_FEED_AD_AFTER = 6;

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
	const { items, title, isPending, isError, error, fetchStatus, refetch } =
		useFeed();
	const showInFeedAd = !useMediaQuery(SIDEBARS_QUERY);
	// The in-feed slot mounts only after the stories arrive (after the shell's own auction), and
	// only with IN_FEED_AD_AFTER stories counting the lead: it follows rest[IN_FEED_AD_AFTER - 2]
	const hasInFeedSlot =
		showInFeedAd && !isPending && !isError && items.length >= IN_FEED_AD_AFTER;
	useAuctionForSlots(hasInFeedSlot ? INLINE_SLOT_ID : "");

	if (isError) {
		return <FeedError error={error} onRetry={() => refetch()} />;
	}

	const [lead, ...rest] = items;
	const latest = newestDate(items);

	// One section and header for loading, loaded and empty: the intro link in it stays the same
	// element when the stories arrive, so a keyboard user who is on it keeps their place
	return (
		<section className="max-w-3xl">
			<FeedHeader
				// isPending, not isLoading: a first load waiting offline is paused, not fetching,
				// and must still show the skeleton rather than an empty feed
				pending={isPending}
				paused={fetchStatus === "paused"}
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
								{showInFeedAd && index + 2 === IN_FEED_AD_AFTER && (
									// Below ad-fit the 300×250 needs the page gutters (index.css)
									<li className="flex justify-center py-6 max-ad-fit:-mx-4">
										<AdSlot
											id={INLINE_SLOT_ID}
											sizes={RECTANGLE_SIZES}
											type="inline"
										/>
									</li>
								)}
							</Fragment>
						))}
					</ul>
				</>
			)}
		</section>
	);
}
