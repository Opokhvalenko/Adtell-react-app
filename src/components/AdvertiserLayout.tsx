import Footer from "./Footer";
import Header from "./Header";
import PageOutlet from "./PageOutlet";

/**
 * The advertiser shell: Stats, Create ad, Ad Demo. No ad slots here: an ad platform does not
 * frame its own tools with third-party banners; Ad Demo renders its own preview slots.
 */
export default function AdvertiserLayout() {
	return (
		<div className="min-h-screen flex flex-col">
			{/* Header and Footer render their own landmarks; wrapping them would nest a second one */}
			<Header variant="advertiser" />
			{/* 16 px gutters at every width: Ad Demo's banner uses the width the auction assumes */}
			<main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">
				<PageOutlet />
			</main>
			<Footer />
		</div>
	);
}
