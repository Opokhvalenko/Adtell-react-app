import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuctionForSlots } from "@/lib/ads/boot";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/useMediaQuery";
import AdSlot from "./ads/AdSlot";
import HouseAd from "./ads/HouseAd";
import {
	bannerSizesFor,
	INLINE_SLOT_ID,
	LEFT_SIDEBAR_QUERY,
	LEFT_SLOT_ID,
	RECTANGLE_SIZES,
	RIGHT_SLOT_ID,
	SIDEBARS_QUERY,
	TOP_SLOT_ID,
} from "./ads/placements";
import { AD_REGION_TEXT } from "./ads/regionText";
import Footer from "./Footer";
import Header from "./Header";
import PageOutlet from "./PageOutlet";
import SkipLink, { MAIN_CONTENT_CLASS, MAIN_CONTENT_ID } from "./SkipLink";

type ReaderLayoutProps = {
	/**
	 * `auction`: the Prebid slots (feed, story, Advertise, About). `house`: two slots that ask only
	 * our own ad server (Privacy, 404), so no auction runs and Prebid is not downloaded.
	 */
	ads?: "auction" | "house";
};

/** The reader shell: feed, stories, Advertise, About, Privacy and 404. */
export default function ReaderLayout({
	ads: adKind = "auction",
}: ReaderLayoutProps) {
	const { pathname } = useLocation();
	const auction = adKind === "auction";
	const wideForRightAd = useMediaQuery(SIDEBARS_QUERY);
	const wideForLeftAd = useMediaQuery(LEFT_SIDEBAR_QUERY);
	// With house slots the page keeps the narrow column at every width: no side columns to make room for
	const hasRightAd = auction && wideForRightAd;
	const hasLeftAd = auction && wideForLeftAd;
	// Chosen once: a new size on resize would empty the slot, and nothing re-runs the auction
	const [bannerSizes] = useState(() =>
		bannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);

	const hasInlineSlot = auction && !hasRightAd && pathname !== "/";
	useAuctionForSlots(
		!auction
			? ""
			: [
					TOP_SLOT_ID,
					hasLeftAd && LEFT_SLOT_ID,
					hasRightAd && RIGHT_SLOT_ID,
					hasInlineSlot && INLINE_SLOT_ID,
				]
					.filter(Boolean)
					.join(" "),
	);

	return (
		<div className="min-h-screen flex flex-col">
			<SkipLink />
			{/* Header and Footer render their own landmarks; wrapping them would nest a second one */}
			<Header />

			{/* Its own landmark: between <header> and <main> the ad would sit outside any */}
			{!auction && <HouseAd placement="top" />}
			{auction && (
				<aside
					aria-label={AD_REGION_TEXT.top}
					// From sm at the left edge of the page's content, on a phone in the middle, as the ad in
					// the feed. No right gutter from sm: 728 and 970 px need its room at their narrowest
					// screens. Below ad-fit the phone banner needs both gutters (index.css)
					className={cn(
						"mx-auto flex w-full justify-center px-4 pt-6 max-ad-fit:px-0 sm:justify-start sm:pr-0",
						// 91 = the page's gutter, the left ad (300 px) and the gap of the grid below
						hasLeftAd ? "max-w-400 sm:pl-91" : "max-w-7xl sm:pl-6",
					)}
				>
					<AdSlot id={TOP_SLOT_ID} sizes={bannerSizes} type="banner" />
				</aside>
			)}

			<div
				className={cn(
					"mx-auto w-full flex-1 px-4 py-8 sm:px-6",
					hasLeftAd && "grid max-w-400 grid-ads-both items-start gap-10",
					hasRightAd &&
						!hasLeftAd &&
						"grid max-w-7xl grid-ads-right items-start gap-10",
					// Ad pages keep the header's width without the right ad too, so the page starts
					// at the header's edge; pages with house slots (Privacy, 404) stay a centred column
					!hasRightAd && (auction ? "max-w-7xl" : "max-w-5xl"),
				)}
			>
				{hasLeftAd && (
					<aside aria-label={AD_REGION_TEXT.side} className="sticky top-20">
						<AdSlot id={LEFT_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
					</aside>
				)}

				{/* At least a screen tall: while a lazy page loads, its small loader would leave the
				    footer in view, and the page arriving would push it out (a layout shift) */}
				<main
					id={MAIN_CONTENT_ID}
					tabIndex={-1}
					className={cn("min-h-dvh min-w-0", MAIN_CONTENT_CLASS)}
				>
					<PageOutlet />
				</main>

				{hasRightAd && (
					<aside aria-label={AD_REGION_TEXT.more} className="sticky top-20">
						<AdSlot id={RIGHT_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
					</aside>
				)}
			</div>

			{/* Narrow screens: one slot under the page; Home shows it inside the feed instead */}
			{hasInlineSlot && (
				<div className="flex justify-center px-4 pb-10 max-ad-fit:px-0">
					<AdSlot id={INLINE_SLOT_ID} sizes={RECTANGLE_SIZES} type="inline" />
				</div>
			)}

			{!auction && <HouseAd placement="bottom" />}
			<Footer />
		</div>
	);
}
