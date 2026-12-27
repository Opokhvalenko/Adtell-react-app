import { Check } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuctionForSlots } from "@/lib/ads/boot";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/useMediaQuery";
import AdSlot from "./ads/AdSlot";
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
import Footer from "./Footer";
import Header from "./Header";
import { Logo } from "./Logo";
import PageOutlet from "./PageOutlet";
import SkipLink, { MAIN_CONTENT_CLASS, MAIN_CONTENT_ID } from "./SkipLink";

/** Names of the ad landmarks, so a screen-reader user can tell them apart and skip them. */
export const AD_REGION_TEXT = {
	top: "Top ad",
	side: "Ads",
	more: "More ads",
} as const;

export const AUTH_TEXT = {
	lead: "News with a live ad auction next to the stories.",
	benefits: [
		"Read full articles from the feed",
		"Run a live header-bidding auction",
		"See the site's ad event stats",
	],
} as const;

/** Sign in and sign up: brand and reasons on the left, the form on the right (one column on phones). */
function AuthShell() {
	return (
		<div className="min-h-screen flex flex-col">
			<SkipLink />
			<Header />
			<main
				id={MAIN_CONTENT_ID}
				tabIndex={-1}
				className={cn(
					"mx-auto grid w-full max-w-5xl flex-1 items-center gap-6 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:gap-16",
					MAIN_CONTENT_CLASS,
				)}
			>
				{/* One logo and one tagline at every width: centred above the card on phones */}
				<section className="text-center lg:text-left">
					<Logo className="justify-center text-xl lg:justify-start" />
					<p className="mt-3 text-sm text-muted lg:mt-4 lg:text-2xl lg:font-semibold lg:tracking-tight lg:text-fg">
						{AUTH_TEXT.lead}
					</p>
					<ul className="mt-6 hidden space-y-3 text-sm text-muted lg:block">
						{AUTH_TEXT.benefits.map((benefit) => (
							<li key={benefit} className="flex items-center gap-2">
								<Check
									aria-hidden="true"
									className="size-4 shrink-0 text-accent"
								/>
								{benefit}
							</li>
						))}
					</ul>
				</section>
				<div className="w-full">
					<div className="card mx-auto w-full max-w-sm p-6 sm:p-8">
						<PageOutlet />
					</div>
				</div>
			</main>
			<Footer />
		</div>
	);
}

type ReaderLayoutProps = {
	/** False for pages that sell or explain the slots (Advertise, 404): no slots, no auction, no Prebid download. */
	ads?: boolean;
};

/** The reader shell: feed, articles, sign-in pages, Advertise and 404. The only shell with ad slots. */
export default function ReaderLayout({ ads = true }: ReaderLayoutProps) {
	const { pathname } = useLocation();
	const onAuthPage = pathname === "/login" || pathname === "/register";
	const wideForRightAd = useMediaQuery(SIDEBARS_QUERY);
	const wideForLeftAd = useMediaQuery(LEFT_SIDEBAR_QUERY);
	// Without ads the page keeps the narrow column at every width: no side columns to make room for
	const hasRightAd = ads && wideForRightAd;
	const hasLeftAd = ads && wideForLeftAd;
	// Chosen once: a new size on resize would empty the slot, and nothing re-runs the auction
	const [bannerSizes] = useState(() =>
		bannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);

	const hasInlineSlot = ads && !hasRightAd && pathname !== "/";
	useAuctionForSlots(
		onAuthPage || !ads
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

	if (onAuthPage) return <AuthShell />;

	return (
		<div className="min-h-screen flex flex-col">
			<SkipLink />
			{/* Header and Footer render their own landmarks; wrapping them would nest a second one */}
			<Header />

			{/* Its own landmark: between <header> and <main> the ad would sit outside any */}
			{ads && (
				<aside
					aria-label={AD_REGION_TEXT.top}
					// Below ad-fit the phone banner needs the gutters (index.css)
					className="flex justify-center px-4 pt-6 max-ad-fit:px-0"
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
					// at the header's edge; pages without ads (Advertise, 404) stay a centred column
					!hasRightAd && (ads ? "max-w-7xl" : "max-w-5xl"),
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

			<Footer />
		</div>
	);
}
