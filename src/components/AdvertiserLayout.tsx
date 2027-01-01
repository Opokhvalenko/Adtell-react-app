import { cn } from "@/lib/cn";
import { useAuth } from "@/store/auth";
import HouseAd from "./ads/HouseAd";
import Footer from "./Footer";
import Header from "./Header";
import PageOutlet from "./PageOutlet";
import SkipLink, { MAIN_CONTENT_CLASS, MAIN_CONTENT_ID } from "./SkipLink";

type Props = {
	/**
	 * Stats, Create ad and My ads: two slots that ask only our own ad server, never a partner, next
	 * to forms and private numbers. Ad Demo and the debug page have their own auction slots instead.
	 */
	houseAds?: boolean;
	/** Ad Demo: a guest gets the public header, as the other tools would only lead to sign-in. */
	openToGuests?: boolean;
};

/** The advertiser shell: Stats, Create ad, My ads, Ad Demo. */
export default function AdvertiserLayout({
	houseAds = false,
	openToGuests = false,
}: Props) {
	// While the session is checked the visitor is most likely signed in: the header does not change
	const isGuest = useAuth((s) => !s.isLoggedIn && !s.isLoading);
	const variant = openToGuests && isGuest ? "public" : "advertiser";
	return (
		<div className="page-shell min-h-screen flex flex-col">
			<SkipLink />
			{/* Header and Footer render their own landmarks; wrapping them would nest a second one */}
			<Header variant={variant} returnHere />
			{houseAds && <HouseAd placement="top" />}
			{/* The header's gutters (24 px from sm): Ad Demo's slot column takes 8 px back on each
			    side, so its banner keeps the 16 px gutters the auction assumes */}
			<main
				id={MAIN_CONTENT_ID}
				tabIndex={-1}
				className={cn(
					"mx-auto w-full max-w-7xl px-4 py-8 sm:px-6",
					MAIN_CONTENT_CLASS,
				)}
			>
				<PageOutlet />
			</main>
			{houseAds && <HouseAd placement="bottom" />}
			<Footer />
		</div>
	);
}
