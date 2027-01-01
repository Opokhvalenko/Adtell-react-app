import { type ReactNode, useId, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { StatTile } from "@/components/ui/StatTile";
import WakeUpNotice from "@/components/WakeUpNotice";
import { cn } from "@/lib/cn";
import { formatCount, formatDayRange } from "@/lib/format";
import {
	AUDIENCE_COUNTS,
	type AudienceCount,
	type AudienceSummary,
	audienceErrorMessage,
	isEmptySummary,
} from "./api";
import { ADVERTISE_TEXT, WINS_NOTE } from "./text";
import { useAudienceSummary } from "./useAudienceSummary";

const COUNT_LABEL: Record<AudienceCount, string> = {
	pageViews: ADVERTISE_TEXT.pageViews,
	auctions: ADVERTISE_TEXT.auctions,
	bids: ADVERTISE_TEXT.bids,
	wins: ADVERTISE_TEXT.wins,
};

const TILE_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3";

/** Skeleton tiles; the words for screen readers are in the block's one status region. */
function LoadingTiles() {
	return (
		<div aria-hidden="true" className={TILE_GRID}>
			{AUDIENCE_COUNTS.map((key) => (
				<StatTile
					key={key}
					label={COUNT_LABEL[key]}
					value={
						<span className="inline-block h-[1lh] w-16 align-top animate-pulse rounded-control bg-surface-2" />
					}
				/>
			))}
		</div>
	);
}

function AudienceTiles({ summary }: { summary: AudienceSummary }) {
	return (
		<>
			<ul aria-label={ADVERTISE_TEXT.audienceList} className={TILE_GRID}>
				{AUDIENCE_COUNTS.map((key) => (
					<StatTile
						key={key}
						as="li"
						label={COUNT_LABEL[key]}
						value={formatCount(summary[key])}
					/>
				))}
			</ul>
			<p className="mt-3 text-sm text-muted">{WINS_NOTE}</p>
		</>
	);
}

function EmptyAudience() {
	return (
		<div className="rounded-card border border-border bg-surface p-4">
			<p className="font-semibold text-fg">{ADVERTISE_TEXT.emptyTitle}</p>
			<p className="mt-1 text-sm text-muted">{ADVERTISE_TEXT.emptyText}</p>
		</div>
	);
}

function AudienceError({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface p-4">
			<p role="alert" className="text-sm text-danger">
				{message}
			</p>
			<Button size="sm" onClick={onRetry}>
				{ADVERTISE_TEXT.retry}
			</Button>
		</div>
	);
}

/** Site-wide totals for the last `SUMMARY_WINDOW_DAYS` days, in four states: loading, error, empty, numbers. */
export function AudienceBlock() {
	const headingId = useId();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const { data, error, isError, fetchStatus, refetch } = useAudienceSummary();
	const range = data ? formatDayRange(data.from, data.to) : null;
	const isLoading = !data && !isError;

	// A retry without data puts the query back to loading, so the button leaves the page:
	// move focus to the block's heading first, or a keyboard user would drop to <body>
	const retry = () => {
		headingRef.current?.focus();
		void refetch();
	};

	// Numbers first: a failed background refresh must not hide totals the visitor already has
	let body: ReactNode;
	if (data)
		body = isEmptySummary(data) ? (
			<EmptyAudience />
		) : (
			<AudienceTiles summary={data} />
		);
	else if (isError)
		body = (
			<AudienceError message={audienceErrorMessage(error)} onRetry={retry} />
		);
	else body = <LoadingTiles />;

	return (
		<section aria-labelledby={headingId}>
			<h2
				id={headingId}
				ref={headingRef}
				tabIndex={-1}
				className="text-xl font-semibold text-fg focus:outline-none"
			>
				{ADVERTISE_TEXT.audienceTitle}
			</h2>
			<p className="mt-1 mb-4 text-sm text-muted">
				{ADVERTISE_TEXT.audienceSub}
				{range && (
					<>
						{" · "}
						<span className="whitespace-nowrap tabular-nums">{range}</span>
					</>
				)}
			</p>
			{/* Always mounted, only its text changes, so screen readers announce it */}
			<output className="sr-only">
				{isLoading ? ADVERTISE_TEXT.loading : null}
			</output>
			{body}
			{/* Render's free tier sleeps: say why the tiles wait instead of leaving a silent skeleton.
			    Its line is reserved only while loading (the offline line shows at once); after load
			    the notice stays mounted but empty and collapses. */}
			<WakeUpNotice
				pending={isLoading}
				paused={fetchStatus === "paused"}
				text={ADVERTISE_TEXT.wakeUp}
				className={cn(
					"mt-3 text-left empty:m-0",
					isLoading && "min-h-10 sm:min-h-5",
				)}
			/>
		</section>
	);
}
