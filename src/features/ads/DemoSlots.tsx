import { useId, useState } from "react";
import AdSlot from "@/components/ads/AdSlot";
import {
	bannerSizesFor,
	RECTANGLE_SIZES,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";

export const DEMO_SLOTS_TEXT = {
	title: "Preview slots",
} as const;

/**
 * The two slots the Ad Demo auction fills. The advertiser shell has no ad slots of its own, so
 * these ids exist on this page only once; the auction module finds them by id.
 */
export default function DemoSlots() {
	const titleId = useId();
	// Chosen once, like the reader shell: a new size on resize would empty the slot
	const [bannerSizes] = useState(() =>
		bannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);

	return (
		<section aria-labelledby={titleId} className="space-y-4">
			<h2 id={titleId} className="text-base font-semibold text-fg">
				{DEMO_SLOTS_TEXT.title}
			</h2>
			{/* The banner needs the width the auction assumes (16 px gutters): from sm the page's
			    gutters are 24 px, so this column takes the 8 px back on each side */}
			<div className="flex flex-col items-center gap-6 sm:-mx-2">
				<AdSlot id={TOP_SLOT_ID} sizes={bannerSizes} type="banner" />
				<AdSlot id={RIGHT_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
			</div>
		</section>
	);
}
