/**
 * The sandboxed ad frame: every ad markup on the site is drawn through it, by the auction
 * (`modules/prebid.auction.js`), by the house slots (`modules/houseAds.js`) and by the small
 * previews in My ads (`HtmlAdThumb.tsx`), so there is one copy of the sandbox rules.
 */

/**
 * Bid markup comes from third parties (and from any registered user via the own ad server),
 * so it runs in a sandboxed iframe WITHOUT `allow-same-origin`: its scripts get an opaque
 * origin and cannot read this page, its cookies or localStorage. An iframe filled with
 * document.write would share the page's origin instead.
 * The frame has no cookies at all, so a creative script that reads document.cookie throws
 * (expected, see docs/ads/PREBID_RESEARCH.md).
 * Clicks may open the advertiser in a NEW tab (popups escape the sandbox, so the landing page
 * works), but no `allow-top-navigation*`: a creative can never move this tab to a phishing page.
 */
export const AD_SANDBOX = [
	"allow-scripts",
	"allow-popups",
	"allow-popups-to-escape-sandbox",
].join(" ");

/**
 * A bid's `adUrl` becomes the frame's address, so only https is accepted: `javascript:` and
 * `data:` would run inside the frame, `http:` is mixed content on this https site.
 * Returns the parsed address, so the frame loads exactly the string that was checked.
 */
export function httpsAdUrl(value) {
	if (typeof value !== "string") return null;
	try {
		const url = new URL(value);
		return url.protocol === "https:" ? url.href : null;
	} catch {
		// Relative or malformed: not an ad address
		return null;
	}
}

export function isHttpsUrl(value) {
	return httpsAdUrl(value) !== null;
}

/** Creative markup for the sandboxed ad frame: a non-blank string. */
export function hasMarkup(bid) {
	return typeof bid?.ad === "string" && bid.ad.trim() !== "";
}

/** A bid the page can show: markup for the sandboxed ad frame, or an https ad URL. */
export function isRenderableBid(bid) {
	return hasMarkup(bid) || isHttpsUrl(bid?.adUrl);
}

/**
 * A frame whose document's color-scheme differs from its <iframe> element's gets an opaque
 * white canvas, and bidders nest their own frames that declare none (= light). So the whole
 * chain is light: the <iframe> element (style below), this document, and the frames inside it
 * all match, every canvas stays transparent, and a dark page shows no white edge.
 */
export const AD_FRAME_SCHEME = "light";
export const AD_DOC_HEAD = `<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="${AD_FRAME_SCHEME}"><style>:root{color-scheme:${AD_FRAME_SCHEME}}html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style>`;

export function createAdFrame(winner, width, height) {
	const ifr = document.createElement("iframe");
	// Screen readers announce a frame by its title
	ifr.title = "Advertisement";
	ifr.setAttribute("sandbox", AD_SANDBOX);
	ifr.setAttribute("scrolling", "no");
	ifr.setAttribute("frameborder", "0");
	ifr.setAttribute("referrerpolicy", "no-referrer");
	ifr.width = String(width);
	ifr.height = String(height);
	// Exactly the creative's size, and see-through: a frame larger than the creative, or an
	// opaque frame canvas, shows as a white edge on the dark theme
	ifr.style.cssText = `display:block;border:0;width:${width}px;height:${height}px;overflow:hidden;background:transparent;color-scheme:${AD_FRAME_SCHEME}`;
	if (hasMarkup(winner)) {
		ifr.src = AD_FRAME_SRC;
	} else {
		const adUrl = httpsAdUrl(winner.adUrl);
		if (adUrl) ifr.src = adUrl;
	}
	return ifr;
}

/**
 * Creative markup no longer goes into `srcdoc`: a srcdoc frame inherits the page CSP, which has
 * no 'unsafe-inline'. It runs in `public/ad-frame.html` instead, a same-site file with its own
 * permissive policy (vercel.json) that also forces the sandbox. See docs/ads/README.md.
 */
export const AD_FRAME_SRC = "/ad-frame.html";
/** Messages between this page and ad-frame.html (the frame has the same strings). */
export const AD_FRAME_MESSAGE = Object.freeze({
	connect: "adtell:ad-frame:connect",
	rendered: "adtell:ad-frame:rendered",
});
/**
 * From the frame's creation to its `rendered` answer: the load of a tiny cached file plus one
 * message round trip. A ceiling, not a measurement: far longer than any bid timeout, so a slow
 * mobile network does not turn a real ad into the empty bar (cold mobile load to be measured on
 * the preview deploy of fix/strict-csp).
 */
export const AD_FRAME_RENDER_TIMEOUT_MS = 5000;

/**
 * Hands the creative document to a markup frame once it has loaded. `onRendered` runs once when
 * the frame says it wrote the document; `onTimeout` runs instead when it does not answer in time.
 */
export function connectAdFrame(ifr, doc, { onRendered, onTimeout }) {
	const { port1, port2 } = new MessageChannel();
	let settled = false;
	const settle = (done) => {
		if (settled) return;
		settled = true;
		clearTimeout(timer);
		port1.close();
		done();
	};
	const timer = setTimeout(() => settle(onTimeout), AD_FRAME_RENDER_TIMEOUT_MS);
	port1.onmessage = (event) => {
		if (event.data === AD_FRAME_MESSAGE.rendered) settle(onRendered);
	};
	// `once`: writing the creative (document.close) fires `load` on the iframe a second time
	ifr.addEventListener(
		"load",
		() => {
			if (settled) return;
			// "*": the sandboxed frame's origin is opaque ("null"), so no origin string can name it.
			// Only a port travels this way; the creative itself goes through the port.
			ifr.contentWindow?.postMessage(AD_FRAME_MESSAGE.connect, "*", [port2]);
			port1.postMessage(doc);
		},
		{ once: true },
	);
}
