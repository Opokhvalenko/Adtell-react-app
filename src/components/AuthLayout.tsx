import { Check } from "lucide-react";
import { Outlet } from "react-router-dom";
import { cn } from "@/lib/cn";
import HouseAd from "./ads/HouseAd";
import Footer from "./Footer";
import Header from "./Header";
import { Logo } from "./Logo";
import SkipLink, { MAIN_CONTENT_CLASS, MAIN_CONTENT_ID } from "./SkipLink";

export const AUTH_TEXT = {
	// A no-break space: «ad» and «auction» stay on one line
	lead: "News with a live ad\u00a0auction next to the stories.",
	benefits: [
		"Read full articles from the feed",
		"Run a live header-bidding auction",
		"See the site's ad event stats",
	],
} as const;

/**
 * Sign in and sign up: brand and reasons on the left, the form on the right (one column on
 * phones). Its own route group, so the route, not the address text, picks this shell: `/LOGIN`
 * and `/login/` get it too. Two house slots, under the header and above the footer, away from
 * the form; no auction runs next to a password field.
 * The form loads after the shell. Below `lg` the one column starts at the top, so the card grows
 * only downwards, and the page's end waits for the form (`page-shell`); from `lg` the two columns
 * stay centred in the space left, and the form's kept height holds everything in place.
 */
export default function AuthLayout() {
	return (
		<div className="max-lg:page-shell min-h-screen flex flex-col">
			<SkipLink />
			<Header />
			<HouseAd placement="top" />
			<main
				id={MAIN_CONTENT_ID}
				tabIndex={-1}
				className={cn(
					"mx-auto grid w-full max-w-5xl content-start items-center gap-6 px-4 py-10 sm:px-6 lg:flex-1 lg:grid-cols-2 lg:content-normal lg:gap-16",
					MAIN_CONTENT_CLASS,
				)}
			>
				{/* One logo and one tagline at every width: centred above the card on phones */}
				<section className="text-center lg:text-left">
					<Logo className="justify-center text-xl lg:justify-start" />
					<p className="mt-3 text-balance text-sm text-muted lg:mt-4 lg:text-2xl lg:font-semibold lg:tracking-tight lg:text-fg">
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
						<Outlet />
					</div>
				</div>
			</main>
			<HouseAd placement="bottom" />
			<Footer />
		</div>
	);
}
