import type { ReactNode } from "react";
import { Suspense, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/useMediaQuery";
import AdSlot from "./ads/AdSlot";
import Footer from "./Footer";
import Header from "./Header";
import Loader from "./Loader";

/** From here the ad sidebars sit next to the content. */
const SIDEBARS_QUERY = "(min-width: 1400px)";
/**
 * Card padding and border plus page gutters around the top banner from `sm` up; the same
 * number as `BANNER_CHROME_PX` in `modules/prebid.auction.js`, which asks bidders only for
 * sizes that fit. Below `sm` the chrome is thinner (30 px), so 320×50 fits a 360 px phone.
 */
const BANNER_CHROME_PX = 58;
const LEADERBOARD_W = 970;
const BANNER_W = 728;

// Module constants: AdSlot re-mounts when `sizes` changes identity. The first size sets the
// slot width, and the auction picks the creative that fits that width.
const WIDE_BANNER_SIZES: SizeStr[] = ["970x90", "728x90"];
const MEDIUM_BANNER_SIZES: SizeStr[] = ["728x90", "468x60"];
const PHONE_BANNER_SIZES: SizeStr[] = ["320x50"];

/** The top-banner sizes for this screen, by the same rule the auction uses. */
export function bannerSizesFor(viewportWidth: number): SizeStr[] {
	if (LEADERBOARD_W + BANNER_CHROME_PX <= viewportWidth)
		return WIDE_BANNER_SIZES;
	if (BANNER_W + BANNER_CHROME_PX <= viewportWidth) return MEDIUM_BANNER_SIZES;
	return PHONE_BANNER_SIZES;
}

const RECTANGLE_SIZES: SizeStr[] = ["300x250"];

/** A lazy page loads inside the frame, so the header and ad slots never disappear. */
function PageOutlet() {
	return (
		<Suspense fallback={<Loader />}>
			<Outlet />
		</Suspense>
	);
}

/** A labelled box for one ad; the label names the bidder the demo slot is wired to. */
function AdCard({
	label,
	children,
	padding = "p-3",
}: {
	label: string;
	children: ReactNode;
	padding?: string;
}) {
	return (
		<div className={cn("card max-w-full", padding)}>
			<p className="mb-2 text-xs font-medium text-muted">{label}</p>
			{children}
		</div>
	);
}

export default function Layout() {
	const { pathname } = useLocation();
	const onAuthPage = pathname === "/login" || pathname === "/register";
	const hasSidebars = useMediaQuery(SIDEBARS_QUERY);
	// Chosen once: a new size on resize would empty the slot, and nothing re-runs the auction
	const [bannerSizes] = useState(() =>
		bannerSizesFor(typeof window === "undefined" ? 0 : window.innerWidth),
	);

	if (onAuthPage) {
		return (
			<div className="min-h-screen flex flex-col">
				<main className="flex-1 flex items-center justify-center p-4 sm:p-6">
					<div className="card w-full max-w-md p-6 sm:p-8">
						<PageOutlet />
					</div>
				</main>
				<Footer />
			</div>
		);
	}

	return (
		<div className="min-h-screen flex flex-col overflow-x-hidden">
			{/* Header and Footer render their own landmarks; wrapping them would nest a second one */}
			<Header />

			<section aria-label="Top banner" className="w-full px-2 pt-6 sm:px-4">
				<div className="flex justify-center">
					<AdCard label="Top banner · Adtelligent" padding="p-1.5 sm:p-3">
						{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
						<AdSlot
							id="ad-top-adtelligent"
							sizes={bannerSizes}
							type="banner"
							className="max-w-full"
						/>
					</AdCard>
				</div>
			</section>

			<div className="flex-1 w-full">
				<div
					className="mx-auto px-4 sm:px-6 py-6"
					style={{ maxWidth: hasSidebars ? 1700 : 1024 }}
				>
					<div
						style={{
							display: "grid",
							gridTemplateColumns: hasSidebars ? "326px 1fr 326px" : "1fr",
							gap: "1.5rem",
							alignItems: "start",
						}}
					>
						{hasSidebars && (
							<aside className="sticky top-24">
								<AdCard label="Adtelligent">
									{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
									<AdSlot
										id="ad-left-adtelligent"
										sizes={RECTANGLE_SIZES}
										type="inline"
									/>
								</AdCard>
							</aside>
						)}

						<main className="card min-w-0 p-4 sm:p-6">
							<PageOutlet />
						</main>

						{hasSidebars && (
							<aside className="flex flex-col gap-4 sticky top-24">
								<AdCard label="Bidmatic">
									{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
									<AdSlot
										id="ad-right-bidmatic"
										sizes={RECTANGLE_SIZES}
										type="inline"
									/>
								</AdCard>
								<AdCard label="Beautiful">
									{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
									<AdSlot
										id="ad-right-beautiful"
										sizes={RECTANGLE_SIZES}
										type="inline"
									/>
								</AdCard>
							</aside>
						)}
					</div>
				</div>
			</div>

			{/* On narrower screens the sidebar ads move into one row under the content */}
			{!hasSidebars && (
				<section aria-label="More ads" className="px-4 pb-8">
					<div className="mx-auto max-w-screen-lg flex flex-wrap justify-center gap-4">
						<AdCard label="Adtelligent">
							{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
							<AdSlot
								id="ad-mobile-adtelligent"
								sizes={RECTANGLE_SIZES}
								type="inline"
							/>
						</AdCard>
						<AdCard label="Bidmatic">
							{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
							<AdSlot
								id="ad-mobile-bidmatic"
								sizes={RECTANGLE_SIZES}
								type="inline"
							/>
						</AdCard>
						<AdCard label="Beautiful">
							{/* biome-ignore lint/correctness/useUniqueElementIds: Prebid requires specific IDs */}
							<AdSlot
								id="ad-mobile-beautiful"
								sizes={RECTANGLE_SIZES}
								type="inline"
							/>
						</AdCard>
					</div>
				</section>
			)}

			<Footer />
		</div>
	);
}
