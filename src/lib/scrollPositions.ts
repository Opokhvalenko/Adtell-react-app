/** sessionStorage key of the router's saved scroll positions; the Privacy page names it. */
export const SCROLL_POSITIONS_KEY = "react-router-scroll-positions";

/**
 * Gives a freshly loaded page its own key in the tab's history. Without one the router calls every
 * full page load «default», so a typed address would open at the last loaded page's position.
 * A reload and Back keep the key, and with it the place. Call before the router is created.
 */
export function markHistoryEntry(): void {
	const { state } = window.history;
	if (state?.key) return;
	const key = Math.random().toString(36).slice(2);
	window.history.replaceState({ ...state, key }, "");
}
