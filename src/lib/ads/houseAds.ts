/** The build's ads switch: on when `VITE_ENABLE_ADS` is unset or "true"; main.tsx reads it too. */
export function adsSwitchedOn(): boolean {
	return (import.meta.env.VITE_ENABLE_ADS ?? "true") === "true";
}

/**
 * Whether house slots ask at all: ads on and an ad module in the build. Read on each call, so a
 * test can switch them.
 */
export function houseAdsOn(): boolean {
	return adsSwitchedOn() && Boolean(import.meta.env.VITE_ADS_MODULE);
}

/** The house slot module, in its own chunk: pages without house slots never download it. */
export function loadHouseAds() {
	return import("../../../modules/houseAds.js");
}
