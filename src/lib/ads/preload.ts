import { matchPath } from "react-router-dom";

/**
 * The Prebid file, as `modules/prebid.auction.js` loads it (`PREBID_SRC`; a test keeps the two
 * equal). Not imported from there: that module is the ad chunk, and main.tsx must not pull it in.
 */
export const PREBID_FILE = "/prebid/prebid.js";

/**
 * First pages that download Prebid early: the reader pages with auction slots (feed, article,
 * About; Privacy and 404 share `ReaderLayout` with house slots only). Advertise has auction slots
 * too, but is left out: on a slow phone the early download delayed its main text by about 0.7 s,
 * and there the text matters more than an earlier ad. Matched like the router: any case, one
 * trailing slash.
 */
export const PREBID_PAGES = ["/", "/news/:id", "/about"] as const;

export function isPrebidPage(pathname: string): boolean {
	return PREBID_PAGES.some((pattern) => matchPath(pattern, pathname) !== null);
}

/**
 * Starts the Prebid download while the first screen renders, instead of after the idle ads boot
 * (on slow 4G the ad showed 2.3 s later without it). Only a download: the file runs when
 * `loadScript` adds its `<script>` with the same URL and no `crossorigin` or `integrity`, so the
 * browser reuses this response. Called from main.tsx, after the main bundle has arrived: started
 * from the HTML (a `Link` header) it shared the network with that bundle and delayed the first
 * screen by 0.5 s on slow 4G. A preload can go unused (the page is left, or hidden, before the ads
 * boot): the cost is one browser console warning, and the file is still downloaded only once.
 */
export function preloadPrebid(doc: Document): void {
	if (!isPrebidPage(doc.location.pathname)) return;
	const links = doc.head.querySelectorAll<HTMLLinkElement>(
		'link[rel="preload"]',
	);
	if ([...links].some((link) => link.getAttribute("href") === PREBID_FILE))
		return;
	const link = doc.createElement("link");
	// Attributes: every browser reflects them, while jsdom has no `as` property for the tests to see
	link.setAttribute("rel", "preload");
	link.setAttribute("as", "script");
	link.setAttribute("href", PREBID_FILE);
	doc.head.append(link);
}
