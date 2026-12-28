import type { Ref } from "react";
import WakeUpNotice from "@/components/WakeUpNotice";
import { FeedIntro } from "./FeedIntro";
import { FEED_TEXT } from "./feedText";

type Props = {
	/** Focus goes to the h1 when «Try again» loaded the feed. */
	readonly titleRef: Ref<HTMLHeadingElement>;
	readonly pending: boolean;
	/** A first load waiting offline: the notice says offline, not a cold start. */
	readonly paused: boolean;
	/** The feed's own title from the API; none while loading. */
	readonly label: string | null;
	/** The story count line, shown once loaded. */
	readonly count: string;
};

/**
 * The Home heading, the intro line and the state line: the cold-start notice while loading, the
 * story count once loaded. Both states have the same height, so the lead card lands where the
 * skeleton's stood. From sm the gap under the header is small, so at 1024×768 a 2-line lead title
 * still ends inside the first screen with the 970×90 banner above it.
 */
export function FeedHeader({ titleRef, pending, paused, label, count }: Props) {
	return (
		// While loading, the notice's two reserved phone lines take 20 px of the gap
		<header className={pending ? "mb-3 sm:mb-4" : "mb-8 sm:mb-4"}>
			{pending ? (
				<>
					<output className="sr-only">{FEED_TEXT.loading}</output>
					<div
						aria-hidden="true"
						className="mb-2 h-4 w-32 animate-pulse rounded bg-surface-2"
					/>
				</>
			) : (
				// Its line is kept even without a title, so the header keeps the skeleton's height
				<p className="mb-2 min-h-4 text-xs font-medium uppercase tracking-wider text-accent">
					{label}
				</p>
			)}
			<h1
				ref={titleRef}
				tabIndex={-1}
				className="text-3xl font-semibold tracking-tight text-fg focus:outline-none sm:text-4xl"
			>
				{FEED_TEXT.title}
			</h1>
			<FeedIntro />
			{pending ? (
				// A cold start is the usual reason for a long wait, so it is said in the first
				// screen. Outside aria-busy, which would hold the announcement back. Its lines are
				// reserved, so nothing jumps when the text appears
				<WakeUpNotice
					pending
					paused={paused}
					text={FEED_TEXT.wakeUp} // One line from sm, two on a phone
					className="mt-2 min-h-10 sm:min-h-5"
				/>
			) : (
				// One line at any width: the label is short enough for a 320 px phone, and the
				// ellipsis catches anything wider, so the header keeps the skeleton's height
				<p
					data-testid="feed-count"
					className="mt-2 truncate text-sm text-muted"
				>
					{count}
				</p>
			)}
		</header>
	);
}
