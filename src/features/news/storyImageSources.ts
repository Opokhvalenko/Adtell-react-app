/**
 * The lead story's picture through Vercel's image service: resized to the box and sent as WebP.
 * Only a Vercel build turns it on (`VITE_IMAGE_OPTIMIZER`, set in `vite.config.ts`); dev,
 * `vite preview`, e2e and CI show the source picture, because only Vercel serves `/_vercel/image`.
 */

/** Must equal `images.sizes` and `images.qualities` in `vercel.json`: other values get a 400. */
export const LEAD_IMAGE_WIDTHS = [828, 1536] as const;
export const LEAD_IMAGE_QUALITY = 75;

const OPTIMIZER_PATH = "/_vercel/image";
const OPTIMIZER_ON = "vercel";

// The lead box is its card's inside: the page gutters, the card's padding and its border, on
// both sides. From sm the gutters and padding grow; the column stops at max-w-3xl, which it
// reaches only once the window has room for it plus the gutters. From lg the picture takes one
// of the card's two equal columns (LEAD_COLUMNS).
const SIDES = 2;
const GUTTER_PX = 16; // px-4
const SM_GUTTER_PX = 24; // sm:px-6
const CARD_PAD_PX = 20; // p-5
const SM_CARD_PAD_PX = 24; // sm:p-6
const BORDER_PX = 1;
const COLUMN_MAX_PX = 768; // max-w-3xl
const REM_PX = 16;
const SM_MIN_PX = 640; // Tailwind sm
const LG_MIN_PX = 1024; // Tailwind lg
const COLUMNS = 2; // lg:grid-cols-2
const COLUMN_GAP_PX = 24; // lg:gap-6

const PHONE_SIDES_PX = SIDES * (GUTTER_PX + CARD_PAD_PX + BORDER_PX);
const SM_SIDES_PX = SIDES * (SM_GUTTER_PX + SM_CARD_PAD_PX + BORDER_PX);
const LEAD_MAX_PX = COLUMN_MAX_PX - SIDES * (SM_CARD_PAD_PX + BORDER_PX);
const LEAD_LG_PX = (LEAD_MAX_PX - COLUMN_GAP_PX) / COLUMNS;
const COLUMN_FULL_REM = (COLUMN_MAX_PX + SIDES * SM_GUTTER_PX) / REM_PX;

/** Which width the browser should pick, from the box above. */
export const LEAD_IMAGE_SIZES = [
	`(min-width: ${LG_MIN_PX / REM_PX}rem) ${LEAD_LG_PX}px`,
	`(min-width: ${COLUMN_FULL_REM}rem) ${LEAD_MAX_PX}px`,
	`(min-width: ${SM_MIN_PX / REM_PX}rem) calc(100vw - ${SM_SIDES_PX}px)`,
	`calc(100vw - ${PHONE_SIDES_PX}px)`,
].join(", ");

export type LeadImageSources = { src: string; srcSet: string; sizes: string };

export function optimizedUrl(url: string, width: number): string {
	return `${OPTIMIZER_PATH}?url=${encodeURIComponent(url)}&w=${width}&q=${LEAD_IMAGE_QUALITY}`;
}

/** Read on each call, not at load, so tests can switch it. `null`: show the source picture. */
export function leadImageSources(url: string): LeadImageSources | null {
	if (import.meta.env.VITE_IMAGE_OPTIMIZER !== OPTIMIZER_ON) return null;
	const [smallest] = LEAD_IMAGE_WIDTHS;
	return {
		src: optimizedUrl(url, smallest),
		srcSet: LEAD_IMAGE_WIDTHS.map((w) => `${optimizedUrl(url, w)} ${w}w`).join(
			", ",
		),
		sizes: LEAD_IMAGE_SIZES,
	};
}
