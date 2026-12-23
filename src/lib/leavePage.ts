import { safeSessionStorage } from "./safe-storage";

export const LAST_HOP_KEY = "adtell_server_page_hop";
/** A second trip to the same backend page within this window means it bounced us back. */
export const HOP_WINDOW_MS = 30_000;

type Hop = { path: string; at: number };

function readHop(): Hop | null {
	try {
		const raw = safeSessionStorage.getItem(LAST_HOP_KEY);
		if (!raw) return null;
		const hop: unknown = JSON.parse(raw);
		if (
			typeof hop === "object" &&
			hop !== null &&
			typeof (hop as Hop).path === "string" &&
			typeof (hop as Hop).at === "number"
		) {
			return hop as Hop;
		}
	} catch {
		// Unreadable marker: treat as no previous trip
	}
	return null;
}

/**
 * True when this tab was just sent to `path` and came straight back (the backend did not see
 * the session and redirected to /login again). The caller then stops instead of looping.
 */
export function justLeftFor(path: string, now = Date.now()): boolean {
	const hop = readHop();
	return hop !== null && hop.path === path && now - hop.at < HOP_WINDOW_MS;
}

/** Signing out ends the trip: a later sign-in may open the backend page again at once. */
export function forgetServerPageTrip(): void {
	safeSessionStorage.removeItem(LAST_HOP_KEY);
}

/** Full page load to a same-origin path; its own module so tests can replace it. */
export function leavePage(path: string, now = Date.now()): void {
	safeSessionStorage.setItem(LAST_HOP_KEY, JSON.stringify({ path, at: now }));
	window.location.replace(path);
}
