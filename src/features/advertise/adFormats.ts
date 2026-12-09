import {
	MEDIUM_BANNER_SIZES,
	PHONE_BANNER_SIZES,
	RECTANGLE_SIZES,
	WIDE_BANNER_SIZES,
} from "@/components/ads/placements";
import type { AdFormatId } from "./text";

export type AdFormat = {
	id: AdFormatId;
	/** Widest first; the first one is drawn as the preview */
	sizes: readonly SizeStr[];
};

/**
 * The formats we sell, built from the sizes the layouts reserve (placements.ts), so the page
 * cannot offer a size the auction never asks for (a test checks it against the auction module).
 */
export const AD_FORMATS: readonly AdFormat[] = [
	{
		id: "leaderboard",
		sizes: [...WIDE_BANNER_SIZES, ...MEDIUM_BANNER_SIZES],
	},
	{
		id: "medium-rectangle",
		sizes: RECTANGLE_SIZES,
	},
	{
		id: "mobile-banner",
		sizes: PHONE_BANNER_SIZES,
	},
];

/** Width and height of a "970x90" size; null for anything else. */
export function sizeParts(size: string): { w: number; h: number } | null {
	const match = /^(\d+)x(\d+)$/.exec(size);
	if (!match) return null;
	const w = Number(match[1]);
	const h = Number(match[2]);
	return w > 0 && h > 0 ? { w, h } : null;
}

/** "970×90": the multiplication sign people expect, not the letter x of the ad tag. */
export const sizeLabel = (size: string): string => size.replace("x", "×");
