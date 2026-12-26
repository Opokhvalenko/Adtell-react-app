import {
	ArrowRight,
	ArrowUp,
	CircleAlert,
	Inbox,
	MessageSquare,
	RefreshCw,
} from "lucide-react";
import { Fragment } from "react";
import { Link } from "react-router-dom";
import AdSlot from "@/components/ads/AdSlot";
import {
	INLINE_SLOT_ID,
	RECTANGLE_SIZES,
	SIDEBARS_QUERY,
} from "@/components/ads/placements";
import { Button } from "@/components/ui/Button";
import WakeUpNotice from "@/components/WakeUpNotice";
import { useAuctionForSlots } from "@/lib/ads/boot";
import { isMalformedResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
	formatAbsoluteDate,
	formatArticleDate,
	isTooFarAhead,
	parseDate,
	sourceName,
} from "@/lib/format";
import { sourceHue } from "@/lib/sourceHue";
import { splitStoryTag } from "@/lib/storyTag";
import { useMediaQuery } from "@/lib/useMediaQuery";
import type { FeedItem } from "@/types/feed";
import { STORY_IMAGE_BOX, StoryImage } from "./StoryImage";
import { useFeed } from "./useFeed";

export const FEED_TEXT = {
	title: "Latest news",
	loading: "Loading news...",
	wakeUp: "Waking up the news server (free hosting, up to a minute)…",
	readMore: "Read more",
	latest: "Latest",
	topStory: "Top story",
	errorTitle: "Failed to load feed",
	errorBody: "The news server did not answer. It may still be waking up.",
	malformedBody:
		"The news server sent an answer we could not read. Try again in a moment.",
	retry: "Try again",
	emptyTitle: "Nothing here yet",
	emptyBody: "Check back later for new stories",
	refresh: "Refresh",
	points: "points",
	comments: "comments",
} as const;

/** "1 story", "20 stories". */
export const storyCount = (n: number) =>
	`${n} ${n === 1 ? "story" : "stories"}`;

/** On narrow screens the one inline ad sits after this many stories. */
const IN_FEED_AD_AFTER = 6;
const SKELETON_ROWS = 5;
/** Fixed placeholder rows: stable keys, never reordered. */
const SKELETON_ROW_KEYS = Array.from(
	{ length: SKELETON_ROWS },
	(_, i) => `skeleton-row-${i}`,
);

/**
 * One placeholder bar per line of the real text: the line keeps the real line's height.
 * `lh` needs Chrome 109, Safari 16.4 or Firefox 120; older browsers get a flat skeleton.
 */
function SkeletonLine({ className }: { className?: string }) {
	return (
		<div className={cn("flex h-[1lh] items-center", className)}>
			{/* Thinner than the line, so two lines read as two bars, not one block */}
			<div className="h-[0.7lh] w-full rounded bg-surface-2" />
		</div>
	);
}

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
	const actionLabel = FEED_TEXT.readMore;
	const showInFeedAd = !useMediaQuery(SIDEBARS_QUERY);
	// The in-feed slot mounts only after the stories arrive (after the shell's own auction), and
	// only with IN_FEED_AD_AFTER stories counting the lead: it follows rest[IN_FEED_AD_AFTER - 2]
	const hasInFeedSlot =
		showInFeedAd && !isPending && !isError && items.length >= IN_FEED_AD_AFTER;
	useAuctionForSlots(hasInFeedSlot ? INLINE_SLOT_ID : "");

	// isPending, not isLoading: a first load waiting offline is paused, not fetching, and must
	// still show the skeleton rather than an empty feed
	if (isPending) return <FeedSkeleton paused={fetchStatus === "paused"} />;

	if (isError) {
		return (
			<div className="max-w-3xl py-16 text-center">
				<CircleAlert
					aria-hidden="true"
					className="mx-auto mb-3 size-8 text-muted"
				/>
				<h1 className="mb-1 text-lg font-semibold text-fg">
					{FEED_TEXT.errorTitle}
				</h1>
				<p className="mb-5 text-sm text-muted">
					{isMalformedResponse(error)
						? FEED_TEXT.malformedBody
						: FEED_TEXT.errorBody}
				</p>
				<Button variant="primary" onClick={() => refetch()}>
					<RefreshCw aria-hidden="true" className="size-4" />
					{FEED_TEXT.retry}
				</Button>
			</div>
		);
	}

	const [lead, ...rest] = items;
	const latest = newestDate(items);

	return (
		<section className="max-w-3xl">
			<header className="mb-8">
				{/* Its line is kept even without a title, so the skeleton's header height always fits */}
				<p className="mb-2 min-h-4 text-xs font-medium uppercase tracking-wider text-accent">
					{title}
				</p>
				<h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
					{FEED_TEXT.title}
				</h1>
				{/* One line at any width: the label is short enough for a 320 px phone, and the
				    ellipsis catches anything wider, so the header keeps the skeleton's height */}
				<p
					data-testid="feed-count"
					className="mt-2 truncate text-sm text-muted"
				>
					{storyCount(items.length)}
					{latest && (
						<>
							{" "}
							· {FEED_TEXT.latest} {latest}
						</>
					)}
				</p>
			</header>

			{!lead ? (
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
					<LeadStory item={lead} actionLabel={actionLabel} />
					<ul className="mt-6 divide-y divide-border">
						{rest.map((item, index) => (
							<Fragment key={item.id}>
								<li>
									<StoryRow item={item} actionLabel={actionLabel} />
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

/** Source, time and (for Hacker News) points and comments of one story. */
function StoryMeta({ item, tag }: { item: FeedItem; tag: string | null }) {
	const source = sourceName(item.link);
	const date = parseDate(item.date);
	return (
		<p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
			{source && (
				<>
					<span
						aria-hidden="true"
						// The colour is picked per domain at runtime, so it cannot be a class
						style={{ backgroundColor: sourceHue(source) }}
						className="flex size-4 shrink-0 items-center justify-center rounded-sm font-semibold uppercase text-white"
					>
						{Array.from(source)[0]}
					</span>
					<span className="truncate font-medium text-fg">{source}</span>
					<span aria-hidden="true">·</span>
				</>
			)}
			<time dateTime={date?.toISOString()} className="shrink-0">
				{formatArticleDate(item.date)}
			</time>
			{tag && (
				<span className="ml-1 shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-ink">
					{tag}
				</span>
			)}
		</p>
	);
}

function StoryStats({ item }: { item: FeedItem }) {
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

type StoryProps = { item: FeedItem; actionLabel: string };

/** The link covers the whole story, so it is one target and one tab stop. */
function StoryLink({
	item,
	actionLabel,
	className,
}: StoryProps & { className: string }) {
	return (
		<Link
			to={`/news/${item.id}`}
			state={{ url: item.link, title: item.title }}
			aria-label={`${actionLabel}: ${item.title}`}
			className={className}
		>
			{actionLabel}
			{/* SEO tools read the link's own text, not aria-label; aria-label keeps the spoken name */}
			<span className="sr-only">{`: ${item.title}`}</span>
			<ArrowRight aria-hidden="true" className="size-3.5" />
		</Link>
	);
}

const LINK_OVERLAY =
	"inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors duration-150 group-hover:text-accent after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent";

function LeadStory({ item, actionLabel }: StoryProps) {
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
				<StoryLink
					item={item}
					actionLabel={actionLabel}
					className={LINK_OVERLAY}
				/>
			</div>
		</article>
	);
}

function StoryRow({ item, actionLabel }: StoryProps) {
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
					<StoryLink
						item={item}
						actionLabel={actionLabel}
						className={LINK_OVERLAY}
					/>
				</div>
			</div>
			<StoryImage url={item.image} variant="row" />
		</article>
	);
}

/** Placeholder rows in the shape of the real list, so nothing jumps when the feed arrives. */
function FeedSkeleton({ paused }: { paused: boolean }) {
	return (
		<section className="max-w-3xl">
			<output className="sr-only">{FEED_TEXT.loading}</output>
			{/* The header's own heights (label line, h1 line), so the lead card below lands
			    exactly where the real one will */}
			<div aria-hidden="true" className="animate-pulse">
				<div className="mb-2 h-4 w-32 rounded bg-surface-2" />
				<div className="h-9 w-56 rounded bg-surface-2 sm:h-10" />
			</div>
			{/* In the count line's place, in the first screen: a cold start is the usual reason for
			    a long wait. Outside aria-busy, which would hold the announcement back. Its lines
			    are reserved and the margins make up the count line plus the header's gap (60 px on
			    every width), so nothing jumps when the text appears or the stories arrive. */}
			<WakeUpNotice
				pending
				paused={paused}
				text={FEED_TEXT.wakeUp} // One line from sm, two on a phone
				className="mt-2 mb-3 min-h-10 sm:mb-8 sm:min-h-5"
			/>
			<div aria-hidden="true" aria-busy="true" className="animate-pulse">
				{/* The lead card line for line (LeadStory): the picture box, margins and line
				    heights of the real one, a title of the usual 3 lines on a phone and 2 from sm,
				    so nothing moves when the stories arrive */}
				<div
					data-testid="feed-skeleton-lead"
					className="rounded-card border border-border p-5 sm:p-6"
				>
					<div
						className={cn(STORY_IMAGE_BOX.lead, "rounded-control bg-surface-2")}
					/>
					<div className="mb-3 mt-4 text-xs">
						<SkeletonLine className="w-24" />
					</div>
					<div data-testid="feed-skeleton-meta" className="text-xs">
						<SkeletonLine className="w-48" />
					</div>
					<div className="mt-2 text-2xl leading-tight sm:text-3xl">
						<SkeletonLine />
						<SkeletonLine className="w-5/6" />
						<SkeletonLine className="w-2/3 sm:hidden" />
					</div>
					<div data-testid="feed-skeleton-stats" className="mt-4 text-xs">
						<SkeletonLine className="w-32" />
					</div>
				</div>
				<div className="mt-6 divide-y divide-border">
					{SKELETON_ROW_KEYS.map((key) => (
						<div
							key={key}
							data-testid="feed-skeleton-row"
							className="flex items-start gap-4 py-4"
						>
							{/* Line for line StoryRow: meta, a title of 2 lines on a phone and 1 from
							    sm, the stats row */}
							<div className="min-w-0 flex-1 text-xs">
								<SkeletonLine className="w-40" />
								<div className="mt-1.5 text-base leading-snug">
									<SkeletonLine />
									<SkeletonLine className="w-2/3 sm:hidden" />
								</div>
								<div className="mt-2">
									<SkeletonLine className="w-24" />
								</div>
							</div>
							<div
								data-testid="feed-skeleton-picture"
								className={cn(
									STORY_IMAGE_BOX.row,
									"rounded-control bg-surface-2",
								)}
							/>
						</div>
					))}
				</div>
			</div>
		</section>
	);
}
