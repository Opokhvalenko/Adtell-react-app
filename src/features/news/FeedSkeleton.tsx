import { cn } from "@/lib/cn";
import { LEAD_COLUMNS } from "./LeadStory";
import { STORY_IMAGE_BOX } from "./StoryImage";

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
 * Placeholder rows in the shape of the real list, so nothing jumps when the feed arrives. Drawn
 * before the feed is known, so the lead has a picture: without one the real card is lower.
 */
export function FeedSkeleton() {
	return (
		<div
			data-page-loading
			aria-hidden="true"
			aria-busy="true"
			className="animate-pulse"
		>
			{/* The lead card line for line (LeadStory): the picture box, margins and line
				    heights of the real one, a title of the usual 3 lines on a phone and 2 from sm,
				    so nothing moves when a lead with a picture arrives */}
			<div
				data-testid="feed-skeleton-lead"
				className={cn(
					"rounded-card border border-border p-5 sm:p-6",
					LEAD_COLUMNS,
				)}
			>
				<div
					className={cn(STORY_IMAGE_BOX.lead, "rounded-control bg-surface-2")}
				/>
				<div className="mt-4 lg:mt-0 lg:self-center">
					<div className="mb-3 text-xs">
						<SkeletonLine className="w-24" />
					</div>
					<div data-testid="feed-skeleton-meta" className="text-xs">
						<SkeletonLine className="w-48" />
					</div>
					<div className="mt-2 text-2xl leading-tight sm:text-3xl lg:text-2xl">
						<SkeletonLine />
						<SkeletonLine className="w-5/6" />
						<SkeletonLine className="w-2/3 sm:hidden" />
					</div>
					<div data-testid="feed-skeleton-stats" className="mt-4 text-xs">
						<SkeletonLine className="w-32" />
					</div>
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
	);
}
