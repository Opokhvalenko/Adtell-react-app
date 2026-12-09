import { Check } from "lucide-react";
import { Suspense, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/useMediaQuery";
import AdSlot from "./ads/AdSlot";
import {
	INLINE_SLOT_ID,
	LEFT_SIDEBAR_QUERY,
	RECTANGLE_SIZES,
	SIDEBARS_QUERY,
} from "./ads/placements";
import Footer from "./Footer";
import Header from "./Header";
import Loader from "./Loader";
import { Logo } from "./Logo";

/**
 * Page gutters around the top banner (16 px each side) plus the slot's 1 px frame on each
 * side (the slot is content-box); the same number as
 * `BANNER_CHROME_PX` in `modules/prebid.auction.js`, whose `topBannerSizes` asks bidders for
 * the same one size (a test keeps the two tables equal).
 */
const BANNER_CHROME_PX = 34;
const LEADERBOARD_W = 970;
const BANNER_W = 728;

// One size per breakpoint, so every page shows the same banner at the same width.
// Module constants: AdSlot re-mounts when `sizes` changes identity.
const WIDE_BANNER_SIZES: SizeStr[] = ["970x90"];
const MEDIUM_BANNER_SIZES: SizeStr[] = ["728x90"];
const PHONE_BANNER_SIZES: SizeStr[] = ["320x50"];

/** The top-banner size for this screen, the single source for every page. */
export function bannerSizesFor(viewportWidth: number): SizeStr[] {
	if (LEADERBOARD_W + BANNER_CHROME_PX <= viewportWidth)
		return WIDE_BANNER_SIZES;
	if (BANNER_W + BANNER_CHROME_PX <= viewportWidth) return MEDIUM_BANNER_SIZES;
	return PHONE_BANNER_SIZES;
}

/** A lazy page loads inside the frame, so the header and ad slots never disappear. */
function PageOutlet() {
	return (
		<Suspense fallback={<Loader />}>
			<Outlet />
		</Suspense>
	);
}

export const AUTH_TEXT = {
	lead: "News with a live ad auction behind every page.",
	benefits: [
		"Read full articles from the feed",
		"Run a live header-bidding auction",
		"See your ad stats by day",
	],
} as const;

/** Sign in and sign up: brand and reasons on the left, the form on the right (one column on phones). */
function AuthShell() {
	return (
		<div className="min-h-screen flex flex-col">
			<Header />
			<main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:gap-16">
				<section className="hidden lg:block">
					<Logo className="text-xl" />
					<p className="mt-4 text-2xl font-semibold tracking-tight text-fg">
						{AUTH_TEXT.lead}
					</p>
					<ul className="mt-6 space-y-3 text-sm text-muted">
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
					<p className="mb-4 text-center text-sm text-muted lg:hidden">
						{AUTH_TEXT.lead}
					</p>
					<div className="card mx-auto w-full max-w-sm p-6 sm:p-8">
						<PageOutlet />
					</div>
				</div>
			</main>
			<Footer />
		</div>
	);
}

export default function Layout() {
	const { pathname } = useLocation();
	const onAuthPage = pathname === "/login" || pathname === "/register";
	const hasRightAd = useMediaQuery(SIDEBARS_QUERY);
	const hasLeftAd = useMediaQuery(LEFT_SIDEBAR_QUERY);
	// Chosen once: a new size on resize would empty the slot, and nothing re-runs the auction
	const [bannerSizes] = useState(() =>
		bannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);

	if (onAuthPage) return <AuthShell />;

	return (
		<div className="min-h-screen flex flex-col">
			{/* Header and Footer render their own landmarks; wrapping them would nest a second one */}
			<Header />

			<div className="flex justify-center px-4 pt-6">
				{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
				<AdSlot
					id="ad-top-adtelligent"
					sizes={bannerSizes}
					type="banner"
					label="Adtelligent"
				/>
			</div>

			<div
				className={cn(
					"mx-auto w-full flex-1 px-4 py-8 sm:px-6",
					hasLeftAd && "grid max-w-400 grid-ads-both items-start gap-10",
					hasRightAd &&
						!hasLeftAd &&
						"grid max-w-7xl grid-ads-right items-start gap-10",
					!hasRightAd && "max-w-5xl",
				)}
			>
				{hasLeftAd && (
					<aside aria-label="Ads" className="sticky top-20">
						{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
						<AdSlot
							id="ad-left-adtelligent"
							sizes={RECTANGLE_SIZES}
							type="inline"
							label="Adtelligent"
						/>
					</aside>
				)}

				<main className="min-w-0">
					<PageOutlet />
				</main>

				{hasRightAd && (
					<aside aria-label="More ads" className="sticky top-20">
						{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
						<AdSlot
							id="ad-right-bidmatic"
							sizes={RECTANGLE_SIZES}
							type="inline"
							label="Bidmatic"
						/>
					</aside>
				)}
			</div>

			{/* Narrow screens: one slot under the page; Home shows it inside the feed instead */}
			{!hasRightAd && pathname !== "/" && (
				<div className="flex justify-center px-4 pb-10">
					<AdSlot
						id={INLINE_SLOT_ID}
						sizes={RECTANGLE_SIZES}
						type="inline"
						label="Bidmatic"
					/>
				</div>
			)}

			<Footer />
		</div>
	);
}
