/** The lead's picture is above its text and beside it from lg; a row's is always beside its text. */
export type StoryImageVariant = "lead" | "row";

/**
 * Must equal `images.sizes` and `images.qualities` in `vercel.json`: other values get a 400.
 * One width per place: each one more is another 800 or so of the 5,000 pictures a month the free
 * plan resizes. A row's box is 128 px at most; the lead's 578 px beside its text, 718 px above it.
 */
export const STORY_IMAGE_WIDTH: Record<StoryImageVariant, number> = {
	row: 256,
	lead: 828,
};
export const STORY_IMAGE_QUALITY = 75;

const OPTIMIZER_PATH = "/_vercel/image";
const OPTIMIZER_ON = "vercel";

/**
 * The backend redirects a story's id to its picture. The only address `vercel.json` lets the
 * service resize: with the pictures' own sites allowed, anybody could spend the monthly limit.
 */
const STORY_PICTURES = "https://adtell-api.onrender.com/api/feed-images";

/**
 * The story's picture through Vercel's image service: resized to its box and sent as WebP.
 * Only a Vercel build turns it on (`VITE_IMAGE_OPTIMIZER`, set in `vite.config.ts`), because only
 * Vercel serves `/_vercel/image`. `null` in dev, `vite preview`, e2e and CI: show the source
 * picture. Read on each call, not at load, so tests can switch it.
 */
export function resizedImageUrl(
	storyId: string,
	variant: StoryImageVariant,
): string | null {
	if (import.meta.env.VITE_IMAGE_OPTIMIZER !== OPTIMIZER_ON) return null;
	const source = encodeURIComponent(`${STORY_PICTURES}/${storyId}`);
	return `${OPTIMIZER_PATH}?url=${source}&w=${STORY_IMAGE_WIDTH[variant]}&q=${STORY_IMAGE_QUALITY}`;
}
