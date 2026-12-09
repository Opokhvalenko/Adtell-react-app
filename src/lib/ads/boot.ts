import { useEffect } from "react";
import { reportError } from "@/reporting/errors-lazy";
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
 * an article. `slotsKey` names that set; an empty key means no slots (the sign-in pages).
 * Before boot it does nothing: main.tsx loads the module when the page is idle, and loading it
 * earlier would compete with the first paint.
 */
export function useAuctionForSlots(slotsKey: string): void {
	useEffect(() => {
		if (!booted || !slotsKey) return;
		Promise.resolve(getAdsModule()?.initAds?.()).catch((e: unknown) => {
			reportError(e, { where: "useAuctionForSlots", slotsKey });
		});
	}, [slotsKey]);
}
