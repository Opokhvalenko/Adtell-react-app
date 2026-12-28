import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { reportError } from "@/reporting/errors";
import { getAdsModule } from "./window";

let booted = false;

/** Called by main.tsx once its first `initAds` is over (the ad module is loaded). */
export function markAdsBooted(): void {
	booted = true;
}

/** Test-only: back to a fresh page. */
export function resetAdsBootForTests(): void {
	booted = false;
}

/**
 * Asks the ad module for an auction whenever the set of slots on screen changes after boot:
 * back from Stats to the feed, signed in from /login, a sidebar after a resize, the slot under
 * an article. `slotsKey` names that set, and the place of a slot that can move on its page; an
 * empty key means no slots (the sign-in pages).
 * A new page asks too, even with the same slots (from 1280 px the feed and a story share them):
 * the module fills only slots without an ad, and a bar from another page counts as empty.
 * The query string is the same page.
 * Before boot it does nothing: main.tsx loads the module when the page is idle, and loading it
 * earlier would compete with the first paint.
 */
export function useAuctionForSlots(slotsKey: string): void {
	const { pathname: page } = useLocation();
	useEffect(() => {
		if (!booted || !slotsKey) return;
		Promise.resolve(getAdsModule()?.initAds?.()).catch((e: unknown) => {
			reportError(e, { where: "useAuctionForSlots", slotsKey, page });
		});
	}, [slotsKey, page]);
}
