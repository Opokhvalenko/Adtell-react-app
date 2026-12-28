import { Newspaper } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { leadImageSources } from "./storyImageSources";

/** The lead's picture is above its text and beside it from lg; a row's is always beside its text. */
export type StoryImageVariant = "lead" | "row";

/**
 * Sized before anything loads (width + ratio), so a slow picture never moves the feed.
 * Shared by the stories and the skeleton, so the skeleton has the same shape.
 * The lead: above its text up to lg, lower from sm so the title stays in the first screen. From
 * lg it stands beside the text, half the card wide, and 1.91/1 is the usual shape of a site's
 * share picture (1200×630), so most pictures fill the box.
 */
export const STORY_IMAGE_BOX: Record<StoryImageVariant, string> = {
	lead: "aspect-video w-full sm:aspect-[2/1] lg:aspect-[1.91/1]",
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

/**
 * Its own state, reset by `key={url}`: a new url gets a fresh try after a broken one.
 * The lead may start with the resized version (`leadImageSources`); if that fails (the service
 * answers 400/404, or 402 past the monthly limit) the source picture is tried, then the
 * placeholder. Rows start with the source picture.
 */
function Picture({
	url,
	variant,
}: {
	url: string;
	variant: StoryImageVariant;
}) {
	const isLead = variant === "lead";
	const resized = isLead ? leadImageSources(url) : null;
	const [stage, setStage] = useState<"resized" | "source" | "broken">(
		resized ? "resized" : "source",
	);
	if (stage === "broken") return <Placeholder />;
	const sources = stage === "resized" ? resized : null;
	return (
		<img
			// A new element for the source picture: the browser picks again from scratch rather
			// than from a changed srcset after an error
			key={stage}
			src={sources?.src ?? url}
			srcSet={sources?.srcSet}
			sizes={sources?.sizes}
			alt=""
			// The lead is in the first screen (the largest element); rows wait for the scroll
			loading={isLead ? "eager" : "lazy"}
			fetchPriority={isLead ? "high" : "auto"}
			decoding="async"
			// The source site does not learn which page of ours the reader is on
			referrerPolicy="no-referrer"
			// The lead can be a logo or a square picture: whole, with bars. A row is a small thumbnail
			className={cn("size-full", isLead ? "object-contain" : "object-cover")}
			onError={() => setStage(stage === "resized" ? "source" : "broken")}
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
