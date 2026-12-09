import {
	ADS_DEBUG,
	BIDMATIC_SOURCE,
	BIDMATIC_SPN,
	ENABLE_BIDMATIC,
	ENABLE_GAM,
	GAM_NETWORK_CALLS,
} from "virtual:ads-config";
import { composeAdsCss } from "/modules/ads.styles.js";
import {
	fetchDirectSoldForSlots,
	OWN_AD_SERVER,
} from "/modules/ownAdServer.js";

/* ───────────────────────── config & constants ─────────────────────────── */

const PORTFOLIO_MODE = !(window.__ads?.enablePrebid ?? true);
/**
 * Our own Prebid build (with the Adtelligent, Bidmatic and pokhvalenko adapters), served from
 * this origin and already included by index.html. No CDN copy: a second, generic Prebid
 * replaced `pbjs` with a build that lacks our adapters, and came without integrity checks.
 */
const PREBID_SRC = "/prebid/prebid.js";

const GPT_SRC = "https://securepubads.g.doubleclick.net/tag/js/gpt.js";
const USE_GAM = !PORTFOLIO_MODE && ENABLE_GAM && !!GAM_NETWORK_CALLS;

/**
 * One top-banner size per breakpoint, widest first: the same table as `bannerSizesFor` in
 * src/components/Layout.tsx (a test keeps them equal). One size, so every page shows the
 * same banner at the same width instead of whichever size happened to win.
 */
const TOP_BANNER_TIERS = [
	[970, 90],
	[728, 90],
	[320, 50],
];
/**
 * The sidebar asks for what the layout reserves (RECTANGLE_SIZES in
 * src/components/ads/placements.ts, a test keeps them equal): 300×250, never 300×600.
 */
export const SIDE_SIZES = [[300, 250]];

const BIDDER_TIMEOUT = 500;
const GPT_SAFE_FALLBACK_DELAY = 300;

const BIDMATIC_ALLOWED = [
	[300, 250],
	[300, 600],
	[320, 50],
	[468, 60],
	[728, 90],
	[970, 90],
];

const BIDMATIC_ALIAS = "bidmatic_local";
const POKH_ALIAS = "pokhvalenko_local";

/* ─────────────────────────── globals & helpers ────────────────────────── */

const w = window;
w.__ads = w.__ads || {};
w.__adslog = w.__adslog || [];
w.__ads.rendered = w.__ads.rendered || {};
w.__ads.renderedByAdId = w.__ads.renderedByAdId || new Set();
w.__ads.alias = w.__ads.alias || {};
w.__ads.lastAuctionAt = w.__ads.lastAuctionAt || 0;

const loadedScripts = new Set();
function loadScript(src, id) {
	return new Promise((resolve, reject) => {
		if (id && document.getElementById(id)) return resolve();
		if (loadedScripts.has(src)) return resolve();
		const s = document.createElement("script");
		if (id) s.id = id;
		s.async = true;
		s.src = src;
		s.onload = () => {
			loadedScripts.add(src);
			resolve();
		};
		s.onerror = (e) => reject(e);
		document.head.appendChild(s);
	});
}

const allowSize = (sizes) =>
	sizes?.some?.(([w0, h0]) =>
		BIDMATIC_ALLOWED.some(([aw, ah]) => aw === w0 && ah === h0),
	);

/** Page gutters plus the slot's 1px frame (see BANNER_CHROME_PX in src/components/Layout.tsx). */
const BANNER_CHROME_PX = 34;

/**
 * The one top-banner size for a screen this wide: the widest tier that fits with the page
 * gutters, the phone banner when none does.
 */
export function topBannerSizes(viewportWidth) {
	const fit = TOP_BANNER_TIERS.find(
		([w0]) => w0 + BANNER_CHROME_PX <= viewportWidth,
	);
	return [fit ?? TOP_BANNER_TIERS[TOP_BANNER_TIERS.length - 1]];
}

export function setSlotSize(el, [W, H]) {
	if (!el) return;
	el.style.display = "inline-block";
	// The slot's 1px frame sits outside the creative, so it never crops or pads it
	el.style.boxSizing = "content-box";
	el.style.width = `${W}px`;
	el.style.height = `${H}px`;
	// The React slot reserves its first size as min-height; a smaller winner must not leave a gap
	el.style.minHeight = `${H}px`;
}

function logEvent(type, payload) {
	const item = { ts: Date.now(), type, payload };
	w.__adslog.unshift(item);
	w.dispatchEvent(new CustomEvent("ads:prebid", { detail: item }));
	if (ADS_DEBUG) console.log("[ads]", type, payload);
}

function injectStylesOnce() {
	if (w.__ads.stylesInjected) return;
	w.__ads.stylesInjected = true;
	const css =
		composeAdsCss({
			includeIframe: true,
			includeSideFixed: false,
		}) +
		`
    .ads-slot{ display:inline-block; vertical-align:top; }
    .ads-placeholder{ width:100%; height:100%; }
  `;
	const style = document.createElement("style");
	style.dataset.ads = "styles";
	style.textContent = css;
	document.head.appendChild(style);
}

/* ───────────────────── quiet demo CMP (TCF/USP/GPP robust stubs) ──────── */

(function installDemoCMP() {
	const pickCb = (...args) => args.find((a) => typeof a === "function");

	try {
		// TCF v2
		if (!w.__tcfapi) {
			const tcData = {
				gdprApplies: false,
				tcfPolicyVersion: 2,
				cmpId: 1,
				cmpVersion: 1,
				eventStatus: "tcloaded",
				cmpStatus: "loaded",
				tcString: "",
			};
			w.__tcfapi = (cmd, _ver, cb) => {
				const callback = pickCb(cb);
				if (typeof callback !== "function") return;
				if (cmd === "addEventListener") {
					try {
						callback(tcData, true);
					} catch {}
					return 1;
				}
				if (cmd === "getTCData") {
					try {
						callback(tcData, true);
					} catch {}
					return;
				}
				if (cmd === "ping") {
					try {
						callback(
							{
								gdprApplies: false,
								cmpLoaded: true,
								cmpStatus: "loaded",
								displayStatus: "hidden",
							},
							true,
						);
					} catch {}
					return;
				}
				try {
					callback(null, false);
				} catch {}
			};
		}

		// USP / USPrivacy
		if (!w.__uspapi) {
			w.__uspapi = (command, _version, callback) => {
				if (typeof callback !== "function") return;
				switch (command) {
					case "registerDeletion":
						try {
							callback(true, true);
						} catch {}
						return;
					case "getUSPData":
					case "getUSPrivacyString":
						try {
							callback({ version: 1, uspString: "1---" }, true);
						} catch {}
						return;
					case "ping":
						try {
							callback({ uspapiLoaded: true, version: 1 }, true);
						} catch {}
						return;
					case "addEventListener":
						try {
							callback({ uspString: "1---" }, true);
						} catch {}
						return;
					default:
						try {
							callback(null, false);
						} catch {}
				}
			};
		}

		// GPP
		if (typeof w.__gpp !== "function") {
			w.__gpp = (command, a, b, c) => {
				const cb = pickCb(a, b, c);
				if (typeof cb !== "function") return;
				if (command === "registerDeletion") {
					try {
						cb(true);
					} catch {}
					return;
				}
				if (command === "ping") {
					try {
						cb(
							{
								gppVersion: "1.1",
								cmpStatus: "loaded",
								signalStatus: "ready",
								supportedAPIs: ["tcfeuv2", "usnat"],
							},
							true,
						);
					} catch {}
					return;
				}
				if (command === "getGPPData") {
					try {
						cb({ gppString: "", applicableSections: [], sections: {} }, true);
					} catch {}
					return;
				}
				if (command === "addEventListener") {
					try {
						cb(
							{
								eventName: "listenerRegistered",
								listenerId: Math.random().toString(36).slice(2),
							},
							true,
						);
					} catch {}
					return;
				}
				if (command === "removeEventListener") {
					try {
						cb(true);
					} catch {}
					return;
				}
				try {
					cb(undefined, false);
				} catch {}
			};
		}
	} catch {}

	// TCF v2 cross-frame protocol: sync.js in ad iframes uses postMessage
	// to find CMP via __tcfapiLocator frame. Without this, "CMP not found".
	try {
		if (!w.frames.__tcfapiLocator) {
			const locFrame = document.createElement("iframe");
			locFrame.name = "__tcfapiLocator";
			locFrame.style.display = "none";
			document.head.appendChild(locFrame);
		}
		w.addEventListener("message", (event) => {
			try {
				const data =
					typeof event.data === "string" ? JSON.parse(event.data) : event.data;
				if (!data?.__tcfapiCall) return;
				const { command, version, callId } = data.__tcfapiCall;
				w.__tcfapi?.(command, version, (result, success) => {
					const msg = {
						__tcfapiReturn: { returnValue: result, success, callId },
					};
					event.source?.postMessage(
						typeof event.data === "string" ? JSON.stringify(msg) : msg,
						"*",
					);
				});
			} catch {}
		});
	} catch {}
})();

/* ───────────────────── containers provided by React ───────────────────── */

function ensureContainers() {
	injectStylesOnce();

	const grab = (id) => {
		const el = document.getElementById(id);
		if (!el) return null;

		el.classList?.add("ads-slot");
		if (!el.style.position || el.style.position === "static") {
			el.style.position = "relative";
		}
		el.style.overflow = "hidden";

		if (el.childNodes?.length === 1 && el.textContent?.trim().length) {
			el.innerHTML = "";
		}
		return el;
	};

	const topAdtelligent = grab("ad-top-adtelligent");
	const leftAdtelligent = grab("ad-left-adtelligent");
	const rightBidmatic = grab("ad-right-bidmatic");
	const rightBeautiful = grab("ad-right-beautiful");
	const mobileBidmatic = grab("ad-mobile-bidmatic");

	if (ADS_DEBUG) {
		console.log("[Prebid] containers", {
			topAdtelligent: !!topAdtelligent,
			leftAdtelligent: !!leftAdtelligent,
			rightBidmatic: !!rightBidmatic,
			rightBeautiful: !!rightBeautiful,
			mobileBidmatic: !!mobileBidmatic,
		});
	}
	return {
		topAdtelligent,
		leftAdtelligent,
		rightBidmatic,
		rightBeautiful,
		mobileBidmatic,
	};
}
/* ───────────────────────────── house creatives ─────────────────────────── */

/** Same text as AD_SLOT_TEXT.empty in AdSlot.tsx (a test keeps them equal). */
export const EMPTY_SLOT_TEXT = "No ad right now";
export const EMPTY_SLOT_HEIGHT_PX = 36;

/**
 * No bid (or a winner without markup): the slot shrinks to a slim labelled bar,
 * styled with the page's tokens, instead of a striped "house" creative.
 */
export function renderEmptySlot(unitId) {
	const el = document.getElementById(unitId);
	if (!el) return;
	const box = document.createElement("div");
	box.className =
		"flex h-full w-full items-center justify-center text-xs text-muted";
	box.dataset.adFallback = "";
	box.textContent = EMPTY_SLOT_TEXT;
	// The bar's height includes its frame
	el.style.boxSizing = "border-box";
	el.style.height = `${EMPTY_SLOT_HEIGHT_PX}px`;
	el.style.minHeight = `${EMPTY_SLOT_HEIGHT_PX}px`;
	el.replaceChildren(box);
	w.__ads.rendered[unitId] = false;
}
/** A plain empty box at the slot size: the slot frame comes from the page, no text, no stripes. */
function ensurePlaceholder(id, size) {
	const el = document.getElementById(id);
	if (!el) return;
	if (el.textContent?.trim().length && !el.querySelector(".ads-placeholder")) {
		el.innerHTML = "";
	}
	let ph = el.querySelector(".ads-placeholder");
	if (!ph) {
		ph = document.createElement("div");
		ph.className = "ads-placeholder";
		el.appendChild(ph);
	}
	setSlotSize(el, size);
}

/* ─────────────────────────────── Prebid load ───────────────────────────── */

let _prebidReady = false;
let _prebidPromise = null;

function pbjsQueueFlush() {
	w.pbjs = w.pbjs || { que: [] };
	return new Promise((res) => w.pbjs.que.push(res));
}

export async function ensurePrebid() {
	if (_prebidReady) return;
	if (_prebidPromise) return _prebidPromise;

	_prebidPromise = (async () => {
		w.pbjs = w.pbjs || { que: [] };

		if (!w.pbjs.libLoaded) await loadScript(PREBID_SRC, "pbjs-lib");

		w.pbjs.que.push(() => {
			const consent = {
				gdpr: { cmpApi: "iab", timeout: 100, allowAuctionWithoutConsent: true },
				usp: { cmpApi: "iab", timeout: 50 },
				gpp: { cmpApi: "iab", timeout: 150 },
			};

			w.pbjs.setConfig?.({
				debug: !!ADS_DEBUG,
				bidderTimeout: BIDDER_TIMEOUT,
				enableSendAllBids: true,
				enableTIDs: true,
				consentManagement: consent,
				userSync: {
					syncEnabled: false,
					iframeEnabled: false,
					pixelEnabled: false,
					filterSettings: {
						iframe: {
							bidders: ["bidmatic_local", "pokhvalenko_local"],
							filter: "include",
						},
					},
				},
				bidderSettings: {
					adtelligent: { bidCpmAdjustment: (c) => c + 0.5 },
					[BIDMATIC_ALIAS]: { bidCpmAdjustment: (c) => c + 0.6 },
					[POKH_ALIAS]: { bidCpmAdjustment: (c) => c + 0.7 },
				},
				floors: w.__ads?.config?.floors ?? {
					enforcement: { enforceFloors: true },
					data: {
						currency: "USD",
						schema: { fields: ["mediaType", "size"] },
						values: {
							"banner|300x250": 0.01,
							"banner|300x600": 0.02,
							"banner|728x90": 0.01,
							"banner|970x90": 0.02,
							"banner|*": 0.005,
						},
					},
				},
				sizeConfig: [
					{
						label: "desktop",
						mediaQuery: "(min-width:1024px)",
						sizesSupported: [
							[970, 90],
							[728, 90],
							[468, 60],
							[320, 50],
							[300, 600],
							[300, 250],
						],
					},
					{
						label: "tablet",
						mediaQuery: "(min-width:768px) and (max-width:1023px)",
						sizesSupported: [
							[728, 90],
							[468, 60],
							[300, 250],
						],
					},
					{
						label: "mobile",
						mediaQuery: "(max-width:767px)",
						sizesSupported: [
							[320, 50],
							[300, 250],
						],
					},
				],
				schain: {
					ver: "1.0",
					complete: 1,
					nodes: [
						{ asi: location.hostname || "localhost", sid: "pub-0001", hp: 1 },
					],
				},
				ortb2: {
					site: {
						domain: location.hostname || "localhost",
						page: location.href,
						ext: {
							data: {
								section: location.pathname.replace(/\//g, "_") || "home",
							},
						},
					},
				},
			});
		});

		await pbjsQueueFlush();
		_prebidReady = true;
	})();

	return _prebidPromise;
}

/* ─────────────────────────────────── GPT ───────────────────────────────── */

let _gptPromise = null;
async function ensureGpt() {
	if (!USE_GAM) return;
	if (w.googletag?.apiReady) return;
	if (_gptPromise) return _gptPromise;
	w.googletag = w.googletag || { cmd: [] };
	_gptPromise = loadScript(GPT_SRC, "gpt-lib");
	return _gptPromise;
}
function slotExists(id) {
	try {
		return (w.googletag?.pubads?.().getSlots?.() || []).some(
			(s) => s.getSlotElementId?.() === id,
		);
	} catch {
		return false;
	}
}
function applyNetworkTargeting() {
	if (!USE_GAM) return;
	w.googletag.cmd.push(() => {
		const pubads = w.googletag.pubads();
		pubads.setTargeting("site", location.hostname || "localhost");
		pubads.setTargeting(
			"section",
			location.pathname.replace(/\//g, "_") || "home",
		);
		pubads.setTargeting("env", import.meta.env.MODE || "dev");
		pubads.setTargeting("prebid", "1");
		try {
			pubads.setRequestNonPersonalizedAds(1);
		} catch {}
	});
}
function defineGptSlots({ topAdtelligent, leftAdtelligent, rightBidmatic }) {
	if (!USE_GAM) return;
	w.googletag.cmd.push(() => {
		const pubads = w.googletag.pubads();
		pubads.disableInitialLoad?.();
		pubads.enableSingleRequest?.();
		pubads.setCentering?.(true);

		if (topAdtelligent && !slotExists(topAdtelligent.id)) {
			const s = w.googletag.defineSlot(
				"/1234567/ad-top",
				topBannerSizes(window.innerWidth),
				topAdtelligent.id,
			);
			if (s) {
				s.addService(pubads);
				s.setTargeting("pos", "top");
			}
		}
		[leftAdtelligent, rightBidmatic].forEach((node) => {
			if (node && !slotExists(node.id)) {
				const s = w.googletag.defineSlot(
					"/1234567/ad-side",
					SIDE_SIZES,
					node.id,
				);
				if (s) {
					s.addService(pubads);
					s.setTargeting("pos", "side");
				}
			}
		});

		pubads.addEventListener("slotRenderEnded", (ev) => {
			const id = ev.slot.getSlotElementId();
			if (ev.isEmpty) {
				if (!w.__ads.rendered[id]) renderEmptySlot(id);
			} else {
				removePlaceholder(id);
				w.__ads.rendered[id] = true;
			}
			if (ADS_DEBUG)
				console.log("[GAM] slotRenderEnded", {
					id,
					empty: ev.isEmpty,
					size: ev.size,
				});
		});

		w.googletag.enableServices?.();
		if (topAdtelligent) w.googletag.display(topAdtelligent.id);
		if (leftAdtelligent) w.googletag.display(leftAdtelligent.id);
		if (rightBidmatic) w.googletag.display(rightBidmatic.id);
	});
}

/* ───────────────────────────────── events ──────────────────────────────── */

function hookPrebidEvents() {
	if (w.__ads.eventsHooked) return;
	w.__ads.eventsHooked = true;
	w.pbjs.que.push(() => {
		const on = (name) =>
			w.pbjs.onEvent?.(name, (payload) => logEvent(`hb:${name}`, payload));
		[
			"auctionInit",
			"beforeRequestBids",
			"requestBids",
			"bidRequested",
			"bidResponse",
			"noBid",
			"bidderDone",
			"bidderError",
			"setTargeting",
			"auctionEnd",
			"bidWon",
			"adRenderSucceeded",
			"adRenderFailed",
			"bidTimeout",
		].forEach(on);
	});
}

/* ───────────────────────────────── adUnits ─────────────────────────────── */

function makeAdUnits({
	topAdtelligent,
	leftAdtelligent,
	rightBidmatic,
	rightBeautiful,
	mobileBidmatic,
}) {
	const units = [];
	const push = (node, sizes) => {
		if (!node) return;
		const bids = biddersForUnit(sizes, node.id);
		if (!bids.length) return;
		units.push({
			code: node.id,
			mediaTypes: { banner: { sizes } },
			schain: {
				ver: "1.0",
				complete: 1,
				nodes: [
					{ asi: location.hostname || "localhost", sid: "pub-0001", hp: 1 },
				],
			},
			bids,
		});
	};
	push(topAdtelligent, topBannerSizes(window.innerWidth));
	push(leftAdtelligent, SIDE_SIZES);
	push(rightBidmatic, SIDE_SIZES);
	push(rightBeautiful, [[300, 250]]);
	push(mobileBidmatic, [[300, 250]]);
	return units;
}

function biddersForUnit(sizes, _unitId) {
	const bidders = [];

	const want = ["adtelligent"];

	function paramsFor(code) {
		const ADTELLIGENT_AID = w.__ads?.config?.ADTELLIGENT_AID ?? 350975;
		if (
			code === "adtelligent" ||
			code === BIDMATIC_ALIAS ||
			code === POKH_ALIAS
		) {
			const p = { aid: Number(ADTELLIGENT_AID) };
			if (code === BIDMATIC_ALIAS) {
				if (Number(BIDMATIC_SOURCE)) p.source = Number(BIDMATIC_SOURCE);
				if (BIDMATIC_SPN) p.spn = BIDMATIC_SPN;
			}
			return { bidder: code, params: p };
		}
		return null;
	}

	want.forEach((code) => {
		const enabled = code === BIDMATIC_ALIAS ? ENABLE_BIDMATIC !== false : true;
		if (enabled && allowSize(sizes)) {
			const p = paramsFor(code);
			if (p) bidders.push(p);
		}
	});

	if (ADS_DEBUG) console.log("[Prebid] bidders for unit:", _unitId, bidders);
	return bidders;
}

/* ─────────────────────────────── selection ─────────────────────────────── */

function preferredBidderFor(code) {
	if (code.includes("top-adtelligent")) return "adtelligent";
	if (code.includes("right-bidmatic")) return BIDMATIC_ALIAS;
	if (code.includes("right-beautiful")) return POKH_ALIAS;
	if (code.includes("mobile-bidmatic")) return POKH_ALIAS;
	return null;
}

function getBidsForCode(code) {
	try {
		const resp = w.pbjs.getBidResponsesForAdUnitCode?.(code) || {};
		return Array.isArray(resp.bids) ? resp.bids : [];
	} catch {
		return [];
	}
}

export { OWN_AD_SERVER };

/**
 * Slots that still need an ad after the first pass. A direct-sold winner in one slot must not
 * end the auction for the others: their programmatic bids often arrive a moment later.
 */
export function slotsWithoutWinner(codes, winners) {
	return codes.filter((code) => !winners.some((wb) => wb.adUnitCode === code));
}

/**
 * End state for slots with no winner: Adtelligent's bid if it answered, otherwise the slim
 * empty bar. Every slot of an auction ends here or in renderDirect, never as a blank box.
 */
export function finishWithoutWinner(codes) {
	for (const code of codes) {
		// A creative already on the page (same adId) is not shown in a second slot
		const adtBid = getBidsForCode(code).find(
			(b) =>
				String(b.bidderCode) === "adtelligent" &&
				!(b.adId && w.__ads.renderedByAdId?.has(b.adId)),
		);
		if (adtBid) renderDirect(adtBid);
		else renderEmptySlot(code);
	}
}

/**
 * Winner of one slot: a line item sold through our own ad server always wins (it is a real
 * order), then the slot's preferred demo bidder, then Adtelligent, then the highest CPM.
 */
export function pickWinner(bids, preferred) {
	const byBidder = (name) =>
		bids.find((b) => String(b.bidderCode || b.bidder) === String(name));
	return (
		byBidder(OWN_AD_SERVER) ||
		(preferred && byBidder(preferred)) ||
		byBidder("adtelligent") ||
		bids.reduce((acc, b) => (!acc || b.cpm > acc.cpm ? b : acc), null)
	);
}

/** Asks our own ad server for a line item per slot, in the one size the slot requests. */
function lookupDirectSold(units) {
	return fetchDirectSoldForSlots(
		units.map((u) => [u.code, (u.mediaTypes?.banner?.sizes || SIDE_SIZES)[0]]),
	);
}

/** Bids per slot, read right away: once the handler awaits, Prebid may start the next auction. */
function snapshotBids(adUnitCodes) {
	return new Map(adUnitCodes.map((code) => [code, getBidsForCode(code)]));
}

/**
 * @param {Map<string, object>} [directSold] own ad server winners per slot code
 * @param {Map<string, object[]>} [bidsByCode] bids captured before any await
 */
function chooseWinners(
	adUnitCodes,
	directSold = new Map(),
	bidsByCode = snapshotBids(adUnitCodes),
) {
	const winners = [];
	for (const code of adUnitCodes) {
		const direct = directSold.get(code);
		const programmatic = bidsByCode.get(code) || [];
		const bids = direct ? [...programmatic, direct] : programmatic;
		if (!bids.length) continue;

		const pick = pickWinner(bids, preferredBidderFor(code));
		if (pick) winners.push(pick);
	}
	return winners;
}

function removePlaceholder(id) {
	const el = document.getElementById(id);
	el?.querySelector(".ads-placeholder")?.remove();
}

/* ─────────────────────────────── rendering ─────────────────────────────── */

function renderDirect(winner) {
	const id = String(winner.adUnitCode || "");
	const el = document.getElementById(id);
	if (!el) {
		console.warn("[Prebid] renderDirect: container not found:", id);
		return;
	}

	w.__ads.rendered[id] = false;

	const W = Number(winner.width || winner.size?.[0] || 300);
	const H = Number(winner.height || winner.size?.[1] || 250);

	if (!el.style.position || el.style.position === "static")
		el.style.position = "relative";
	el.style.overflow = "hidden";
	setSlotSize(el, [W, H]);
	removePlaceholder(id);

	try {
		el.innerHTML = "";
	} catch {}

	// No markup and no ad URL: an honest empty slot instead of an empty frame
	if (!winner.ad && !winner.adUrl) {
		renderEmptySlot(id);
		return;
	}

	el.appendChild(createAdFrame(winner, W, H));
	w.__ads.rendered[id] = true;
	if (winner.adId) w.__ads.renderedByAdId.add(winner.adId);
}

/**
 * Bid markup comes from third parties (and from any registered user via the own ad server),
 * so it runs in a sandboxed iframe WITHOUT `allow-same-origin`: its scripts get an opaque
 * origin and cannot read this page, its cookies or localStorage. Clicks may open new tabs.
 * An iframe filled with document.write would share the page's origin instead.
 */
const AD_SANDBOX = [
	"allow-scripts",
	"allow-popups",
	"allow-popups-to-escape-sandbox",
	"allow-top-navigation-by-user-activation",
].join(" ");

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
	if (winner.ad) {
		ifr.srcdoc = `${AD_DOC_HEAD}${String(winner.ad)}`;
	} else if (winner.adUrl) {
		ifr.src = String(winner.adUrl);
	}
	return ifr;
}

/* ───────────────────────────── public API ──────────────────────────────── */

let _initOnce = false;

export async function initAds() {
	if (_initOnce) {
		const slots = ensureContainers();
		if (!hasAny(slots)) return;
		return requestAndDisplay();
	}

	_initOnce = true;

	let slots = ensureContainers();
	let tries = 0;
	while (!hasAny(slots) && tries < 10) {
		await new Promise((r) =>
			"requestIdleCallback" in window
				? requestIdleCallback(r)
				: setTimeout(r, 50),
		);
		slots = ensureContainers();
		tries++;
	}
	if (!hasAny(slots)) return;

	initAnalytics();
	await ensurePrebid();
	await pbjsQueueFlush();
	await pbjsQueueFlush();

	await ensureGpt();
	hookPrebidEvents();
	applyNetworkTargeting();
	defineGptSlots(slots);

	await requestAndDisplay();
}

function hasAny(s) {
	return !!(
		s.topAdtelligent ||
		s.leftAdtelligent ||
		s.rightBidmatic ||
		s.rightBeautiful ||
		s.mobileBidmatic
	);
}

function initAnalytics() {
	if (w.__ads.analytics) return;
	w.__ads.uid =
		w.__ads.uid ||
		`u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	w.__ads.geo = w.__ads.geo || "US";
	w.__ads.analytics = { report: () => {} };
	if (ADS_DEBUG) console.log("[analytics] init", { uid: w.__ads.uid });
}

let _auctionInFlight = false;

function resetRenderFlags(codes) {
	if (!codes) return;
	codes.forEach((c) => {
		w.__ads.rendered[c] = false;
	});
}

export async function requestAndDisplay(adUnits) {
	await ensurePrebid();
	await pbjsQueueFlush();
	await pbjsQueueFlush();

	if (_auctionInFlight) return;
	_auctionInFlight = true;

	const slots = ensureContainers();
	const units = adUnits || makeAdUnits(slots);
	if (!units.length) {
		_auctionInFlight = false;
		return;
	}

	const codes = units.map((u) => u.code);
	resetRenderFlags(codes);

	for (const u of units) {
		const first = (u.mediaTypes?.banner?.sizes || [[300, 250]])[0];
		ensurePlaceholder(u.code, first);
	}

	w.__lastCodes = codes.slice();

	const directSold = lookupDirectSold(units);

	w.pbjs.que.push(() => {
		try {
			w.pbjs.removeAdUnit?.();
		} catch {}
		w.pbjs.addAdUnits?.(units);
		logEvent("hb:addAdUnits", units);

		w.pbjs.requestBids?.({
			adUnitCodes: codes,
			timeout: BIDDER_TIMEOUT,
			bidsBackHandler: async () => {
				const bidsByCode = snapshotBids(codes);
				const winners = chooseWinners(codes, await directSold, bidsByCode);
				// Slots still without a winner (programmatic bids often arrive a moment later)
				const pending = slotsWithoutWinner(codes, winners);

				if (winners.length) {
					logEvent("hb:bidsBackHandler", { codes, winners });
					if (USE_GAM && w.googletag?.apiReady) {
						w.pbjs.setTargetingForGPTAsync?.(codes);
						w.googletag.cmd.push(() => w.googletag.pubads().refresh());
						setTimeout(() => {
							for (const wb of winners) {
								renderDirect(wb);
							}
							_auctionInFlight = false;
							w.__ads.lastAuctionAt = Date.now();
						}, GPT_SAFE_FALLBACK_DELAY);
					} else {
						for (const wb of winners) {
							renderDirect(wb);
						}
						_auctionInFlight = false;
						w.__ads.lastAuctionAt = Date.now();
					}
					if (!pending.length) return;
				}

				setTimeout(async () => {
					const late = chooseWinners(pending, await directSold);
					if (late.length) {
						logEvent("hb:bidsBackHandler:late", {
							codes: pending,
							winners: late,
						});
						for (const wb of late) {
							renderDirect(wb);
						}
						// Slots the late pass did not fill must not stay as blank boxes
						finishWithoutWinner(slotsWithoutWinner(pending, late));
						_auctionInFlight = false;
						w.__ads.lastAuctionAt = Date.now();
						return;
					}

					finishWithoutWinner(pending);
					logEvent("hb:bidsBackHandler:none", { adUnitCodes: pending });
					_auctionInFlight = false;
					w.__ads.lastAuctionAt = Date.now();
				}, 250);
			},
		});
	});
}

export async function refreshAds(codes) {
	await ensurePrebid();
	await pbjsQueueFlush();
	await pbjsQueueFlush();

	if (Date.now() - (w.__ads.lastAuctionAt || 0) < 1200) return;

	const slots = ensureContainers();
	const units = makeAdUnits(slots);
	const adUnitCodes = codes || units.map((u) => u.code);
	if (!adUnitCodes.length) return;

	resetRenderFlags(adUnitCodes);

	const directSold = lookupDirectSold(units);

	w.pbjs.que.push(() => {
		try {
			w.pbjs.removeAdUnit?.();
		} catch {}
		w.pbjs.addAdUnits?.(units);

		w.pbjs.requestBids?.({
			adUnitCodes,
			timeout: BIDDER_TIMEOUT,
			bidsBackHandler: async () => {
				const bidsByCode = snapshotBids(adUnitCodes);
				const winners = chooseWinners(
					adUnitCodes,
					await directSold,
					bidsByCode,
				);
				// Slots still without a winner (programmatic bids often arrive a moment later)
				const pending = slotsWithoutWinner(adUnitCodes, winners);

				if (winners.length) {
					logEvent("hb:bidsBackHandler", { adUnitCodes, winners });
					if (USE_GAM && w.googletag?.apiReady) {
						w.pbjs.setTargetingForGPTAsync?.(adUnitCodes);
						w.googletag.cmd.push(() => w.googletag.pubads().refresh());
						setTimeout(() => {
							for (const wb of winners) {
								renderDirect(wb);
							}
							w.__ads.lastAuctionAt = Date.now();
						}, GPT_SAFE_FALLBACK_DELAY);
					} else {
						for (const wb of winners) {
							renderDirect(wb);
						}
						w.__ads.lastAuctionAt = Date.now();
					}
					if (!pending.length) return;
				}

				setTimeout(async () => {
					const late = chooseWinners(pending, await directSold);
					if (late.length) {
						const seen2 = new Set();
						const uniq = late.filter((wb) => {
							const id = wb.adId;
							if (!id) return true;
							if (seen2.has(id)) return false;
							seen2.add(id);
							return true;
						});
						logEvent("hb:bidsBackHandler:late", {
							adUnitCodes: pending,
							winners: uniq,
						});
						for (const wb of uniq) {
							renderDirect(wb);
						}
						finishWithoutWinner(slotsWithoutWinner(pending, uniq));
						w.__ads.lastAuctionAt = Date.now();
						return;
					}

					finishWithoutWinner(pending);
					logEvent("hb:bidsBackHandler:none", { adUnitCodes: pending });
					w.__ads.lastAuctionAt = Date.now();
				}, 250);
			},
		});
	});
}

export default {
	initAds,
	requestAndDisplay,
	refreshAds,
	mount: initAds,
	unmount: () => {},
};
