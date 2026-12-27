/**
 * Direct-sold line items from our own ad server (created on the "Create ad" page).
 * Like direct deals in a real ad server they outrank programmatic (Prebid) bids, and they are
 * rendered in the same sandboxed iframe as any other bid.
 *
 * The request goes to /api/bid on the site's own origin (Vercel rewrite in production,
 * Vite proxy in development), so no CORS and no third-party cookie are involved.
 */

export const OWN_AD_SERVER = "adtell";
/**
 * How long a slot waits for `/api/bid`. The auction holds every slot until this answer (or the
 * abort), because a line item outranks programmatic bids. 800 ms lost line items the server sent
 * a little later and left slots empty (AFE-R77). Measured on prod 22.12 through the site's own
 * origin: awake server, 20 in a row and 3 bursts of 5, all 200, slowest 1.0 s; the backend's own
 * log has p95 0.99 s with 3+ parallel requests. About twice the slowest answer, capped at 2 s.
 * The cost: while the server hangs, every slot waits up to this long. A server asleep on Render
 * (about 40 s) is past any limit a reader would wait for; the slot then falls back.
 */
export const REQUEST_TIMEOUT_MS = 2000;
const NO_LINE_ITEM = 204;

/**
 * @param {string} code
 * @param {[number, number]} size
 * @param {RequestCredentials} [credentials] "omit" asks as a guest: then the server picks only the
 *   operator's line items, never ones a signed-in viewer's account made
 */
export async function fetchDirectSold(
	code,
	[width, height],
	credentials = "same-origin",
) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
	try {
		const query = new URLSearchParams({
			size: `${width}x${height}`,
			type: "banner",
		});
		const res = await fetch(`/api/bid?${query}`, {
			credentials,
			signal: controller.signal,
		});
		if (!res.ok || res.status === NO_LINE_ITEM) return null;
		const body = await res.json();
		if (!body?.adm) return null;
		return {
			adUnitCode: code,
			bidderCode: OWN_AD_SERVER,
			ad: String(body.adm),
			width: Number(body.w) || width,
			height: Number(body.h) || height,
			cpm: Number(body.cpm) || 0,
			creativeId: String(body.lineItemId || ""),
		};
	} catch {
		// Ad server down, too slow or a bad body: the slot falls back to a bidder's bid for it,
		// or to the empty bar when no bidder bid
		return null;
	} finally {
		clearTimeout(timer);
	}
}

/** @param {Array<[string, [number, number]]>} slots code + chosen size per slot */
export async function fetchDirectSoldForSlots(slots) {
	const results = await Promise.all(
		slots.map(async ([code, size]) => [
			code,
			await fetchDirectSold(code, size),
		]),
	);
	return new Map(results.filter(([, winner]) => winner));
}
