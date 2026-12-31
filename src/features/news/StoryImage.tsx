import { Newspaper } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { resizedImageUrl, type StoryImageVariant } from "./storyImageSources";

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
 * Starts with the resized version (`resizedImageUrl`). If that fails, the source picture is tried,
 * then the placeholder. The service answers 402 past the monthly limit and 404 for a story the
 * backend no longer has; that it follows the backend's redirect is not in Vercel's docs.
 */
function Picture({
	id,
	url,
	variant,
}: {
	id: string;
	url: string;
	variant: StoryImageVariant;
}) {
	const isLead = variant === "lead";
	const resized = resizedImageUrl(id, variant);
	const [stage, setStage] = useState<"resized" | "source" | "broken">(
		resized ? "resized" : "source",
	);
	if (stage === "broken") return <Placeholder />;
	return (
		<img
			// A new element for the source picture, so nothing of the failed one is left
			key={stage}
			src={stage === "resized" && resized ? resized : url}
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
	id,
	url,
	variant,
}: {
	/** The story's id: the resized picture is asked for by it. */
	id: string;
	url: string | null;
	variant: StoryImageVariant;
}) {
	return (
		<div className={cn(STORY_IMAGE_BOX[variant], FRAME)}>
			{url ? (
				<Picture key={url} id={id} url={url} variant={variant} />
			) : (
				<Placeholder />
			)}
		</div>
	);
}
