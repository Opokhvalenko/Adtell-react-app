import { useEffect, useRef, useState } from "react";
import { houseAdsOn, loadHouseAds } from "@/lib/ads/houseAds";
import type { SizeStr } from "@/lib/ads/window";
import { reportError } from "@/reporting/errors";
import AdSlotBox, { AD_SLOT_TEXT } from "./AdSlotBox";
import {
	HOUSE_BOTTOM_SLOT_ID,
	HOUSE_TOP_SLOT_ID,
	houseBannerSizesFor,
	parseSize,
} from "./placements";
import { AD_REGION_TEXT } from "./regionText";

type Status = "loading" | "shown" | "empty";

type SlotProps = { id: string; sizes: SizeStr[] };

/**
 * One slot that asks only our own ad server, at once when it mounts. With no ad, or when the
 * server fails, it says so and keeps its full size, so nothing below it moves.
 */
export function HouseAdSlot({ id, sizes }: SlotProps) {
	const frameHostRef = useRef<HTMLDivElement>(null);
	const [status, setStatus] = useState<Status>("loading");
	const size = parseSize(sizes[0]);

	useEffect(() => {
		const host = frameHostRef.current;
		if (!host) return;
		if (!houseAdsOn()) {
			setStatus("empty");
			return;
		}
		const controller = new AbortController();
		const { w, h } = parseSize(sizes[0]);
		loadHouseAds()
			.then((mod) => mod.showHouseAd(host, id, [w, h], controller.signal))
			.then((result) => {
				if (!controller.signal.aborted) setStatus(result);
			})
			.catch((e: unknown) => {
				reportError(e, { where: "HouseAdSlot", id });
				if (!controller.signal.aborted) setStatus("empty");
			});
		return () => {
			controller.abort();
			host.replaceChildren();
		};
	}, [id, sizes]);

	return (
		<AdSlotBox id={id} width={size.w} height={size.h} banner>
			{/* The module puts the ad frame here; React never renders into it */}
			<div ref={frameHostRef} />
			{status === "empty" && (
				<span className="text-xs text-muted">{AD_SLOT_TEXT.empty}</span>
			)}
		</AdSlotBox>
	);
}

const PLACEMENTS = {
	top: { id: HOUSE_TOP_SLOT_ID, name: AD_REGION_TEXT.top, rowClass: "pt-6" },
	bottom: {
		id: HOUSE_BOTTOM_SLOT_ID,
		name: AD_REGION_TEXT.more,
		rowClass: "pb-10",
	},
} as const;

/** A house banner in its own named landmark: under the header (`top`) or above the footer. */
export default function HouseAd({
	placement,
}: {
	placement: keyof typeof PLACEMENTS;
}) {
	const { id, name, rowClass } = PLACEMENTS[placement];
	// Chosen once, like the reader banner: a new size on resize would empty the slot
	const [sizes] = useState(() =>
		houseBannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);
	return (
		<aside
			aria-label={name}
			data-page-end={placement === "bottom" ? "" : undefined}
			// Below ad-fit the phone banner needs the gutters (index.css)
			className={`flex justify-center px-4 max-ad-fit:px-0 ${rowClass}`}
		>
			<HouseAdSlot id={id} sizes={sizes} />
		</aside>
	);
}
