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

type Props = {
	/** What fills the slots on this page. */
	note?: string;
};

/**
 * The two slots the Ad Demo auction fills. The advertiser shell has no ad slots of its own, so
 * these ids exist on this page only once; the auction module finds them by id.
 */
export default function DemoSlots({ note }: Props) {
	const titleId = useId();
	// Chosen once, like the reader shell: a new size on resize would empty the slot
	const [bannerSizes] = useState(() =>
		bannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);

	return (
		<section aria-labelledby={titleId} className="space-y-4">
			<div className="space-y-1">
				<h2 id={titleId} className="text-base font-semibold text-fg">
					{DEMO_SLOTS_TEXT.title}
				</h2>
				{note && <p className="text-sm text-muted">{note}</p>}
			</div>
			{/* The banner needs the width the auction assumes (16 px gutters): from sm the page's
			    gutters are 24 px, so this column takes the 8 px back on each side; below ad-fit
			    (index.css) no banner fits beside the gutters, so it takes all 16 px back */}
			<div className="flex flex-col items-center gap-6 max-ad-fit:-mx-4 sm:-mx-2">
				<AdSlot id={TOP_SLOT_ID} sizes={bannerSizes} type="banner" />
				<AdSlot id={RIGHT_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
			</div>
		</section>
	);
}
