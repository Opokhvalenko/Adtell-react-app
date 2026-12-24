import { Newspaper } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

/** The lead story's picture spans the card; a row's sits beside its text. */
export type StoryImageVariant = "lead" | "row";

/**
 * Sized before anything loads (width + ratio), so a slow picture never moves the feed.
 * Shared by the stories and the skeleton, so the skeleton has the same shape.
 * The lead gets lower on wider screens, so its title stays in the first screen: from lg the
 * card is as wide as it gets (max-w-3xl), and 3/1 keeps a 2-line title inside 1024×768 under
 * the top banner.
 */
export const STORY_IMAGE_BOX: Record<StoryImageVariant, string> = {
	lead: "aspect-video w-full sm:aspect-[2/1] lg:aspect-[3/1]",
	row: "aspect-video w-24 shrink-0 sm:w-32",
};

const FRAME = "overflow-hidden rounded-control bg-surface-2";

/** Neutral: the title next to it names the story, so it is hidden from screen readers. */
function Placeholder() {
	return (
		<span
			aria-hidden="true"
			data-testid="story-image-placeholder"
			className="flex size-full items-center justify-center text-muted"
		>
			<Newspaper className="size-6" />
		</span>
	);
}

/** Its own state, reset by `key={url}`: a new url gets a fresh try after a broken one. */
function Picture({
	url,
	variant,
}: {
	url: string;
	variant: StoryImageVariant;
}) {
	const [broken, setBroken] = useState(false);
	if (broken) return <Placeholder />;
	const isLead = variant === "lead";
	return (
		<img
			src={url}
			alt=""
			// The lead is in the first screen (the largest element); rows wait for the scroll
			loading={isLead ? "eager" : "lazy"}
			fetchPriority={isLead ? "high" : "auto"}
			decoding="async"
			// The source site does not learn which page of ours the reader is on
			referrerPolicy="no-referrer"
			className="size-full object-cover"
			onError={() => setBroken(true)}
		/>
	);
}

/**
 * A story's picture, decorative like its empty `alt`. `url` is already checked (https only, in
 * `api.ts`); without one, or when it fails to load, a neutral placeholder keeps the box.
 * Not positioned: the story link's overlay (`after:absolute`) is, so it paints on top and a
 * click on the picture opens the story.
 */
export function StoryImage({
	url,
	variant,
}: {
	url: string | null;
	variant: StoryImageVariant;
}) {
	return (
		<div className={cn(STORY_IMAGE_BOX[variant], FRAME)}>
			{url ? (
				<Picture key={url} url={url} variant={variant} />
			) : (
				<Placeholder />
			)}
		</div>
	);
}
