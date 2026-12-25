import {
	ADS_DEBUG,
	BIDMATIC_SOURCE,
	BIDMATIC_SPN,
	ENABLE_BIDMATIC,
	ENABLE_GAM,
	GAM_NETWORK_CALLS,
} from "virtual:ads-config";
import "/modules/ads.css";
import "/modules/prebid.ads.css";
import { ADS_DEBUG_LOG_MAX, ADS_LOG_MAX, pushAdsLog } from "/modules/adsLog.js";
import {
	fetchDirectSoldForSlots,
	OWN_AD_SERVER,
	REQUEST_TIMEOUT_MS,
} from "/modules/ownAdServer.js";

/* ───────────────────────── config & constants ─────────────────────────── */

/**
 * Our own Prebid build (with the Adtelligent, Bidmatic and pokhvalenko adapters), served from
 * this origin and loaded by `ensurePrebid` only when a page has ad slots (index.html does not
 * include it, so pages without ads never download it). No CDN copy: a second, generic Prebid
 * replaced `pbjs` with a build that lacks our adapters, and came without integrity checks.
 */
const PREBID_SRC = "/prebid/prebid.js";

const GPT_SRC = "https://securepubads.g.doubleclick.net/tag/js/gpt.js";
/** The Adtelligent test account; the Bidmatic and pokhvalenko aliases send it too. */
const ADTELLIGENT_AID = 350975;
const USE_GAM = ENABLE_GAM && !!GAM_NETWORK_CALLS;

/**
 * One top-banner size per breakpoint, widest first: the same table as `bannerSizesFor` in
 * src/components/ads/placements.ts (a test keeps them equal). One size, so every page shows the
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
/** The top banner's slot (TOP_SLOT_ID in src/components/ads/placements.ts, a test keeps them equal). */
export const TOP_SLOT_ID = "ad-top-adtelligent";

export const BIDDER_TIMEOUT = 500;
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

/** How many entries `window.__adslog` keeps (see modules/adsLog.js). */
const LOG_MAX = ADS_DEBUG ? ADS_DEBUG_LOG_MAX : ADS_LOG_MAX;

/* ─────────────────────────── globals & helpers ────────────────────────── */

const w = window;
w.__ads = w.__ads || {};
w.__adslog = w.__adslog || [];
w.__ads.rendered = w.__ads.rendered || {};
w.__ads.renderedByAdId = w.__ads.renderedByAdId || new Set();
w.__ads.alias = w.__ads.alias || {};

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
		s.onerror = (e) => {
			// A failed tag must not count as loaded: the next call tries again
			s.remove();
			reject(e);
		};
		document.head.appendChild(s);
	});
}

const allowSize = (sizes) =>
	sizes?.some?.(([w0, h0]) =>
		BIDMATIC_ALLOWED.some(([aw, ah]) => aw === w0 && ah === h0),
	);

/**
 * Page gutters plus the slot's 1px frame (see BANNER_CHROME_PX in src/components/ads/placements.ts).
 * It only picks the tier: on narrower screens the page drops the gutters around the phone banner.
 */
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
	pushAdsLog(item, LOG_MAX);
	w.dispatchEvent(new CustomEvent("ads:prebid", { detail: item }));
	if (ADS_DEBUG) console.log("[ads]", type, payload);
}

/* ───────────────────── quiet demo CMP (TCF/USP/GPP robust stubs) ──────── */

(function installDemoCMP() {
	const pickCb = (...args) => args.find((a) => typeof a === "function");
	/** A caller's callback that throws is the caller's bug; the stub must keep answering others. */
	const callSafely = (fn, ...args) => {
		try {
			fn(...args);
		} catch {
			// deliberately ignored, see above
		}
	};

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
					callSafely(callback, tcData, true);
					return 1;
				}
				if (cmd === "getTCData") {
					callSafely(callback, tcData, true);
					return;
				}
				if (cmd === "ping") {
					callSafely(
						callback,
						{
							gdprApplies: false,
							cmpLoaded: true,
							cmpStatus: "loaded",
							displayStatus: "hidden",
						},
						true,
					);
					return;
				}
				callSafely(callback, null, false);
			};
		}

		// USP / USPrivacy
		if (!w.__uspapi) {
			w.__uspapi = (command, _version, callback) => {
				if (typeof callback !== "function") return;
				switch (command) {
					case "registerDeletion":
						callSafely(callback, true, true);
						return;
					case "getUSPData":
					case "getUSPrivacyString":
						callSafely(callback, { version: 1, uspString: "1---" }, true);
						return;
					case "ping":
						callSafely(callback, { uspapiLoaded: true, version: 1 }, true);
						return;
					case "addEventListener":
						callSafely(callback, { uspString: "1---" }, true);
						return;
					default:
						callSafely(callback, null, false);
				}
			};
		}

		// GPP
		if (typeof w.__gpp !== "function") {
			w.__gpp = (command, a, b, c) => {
				const cb = pickCb(a, b, c);
				if (typeof cb !== "function") return;
				if (command === "registerDeletion") {
					callSafely(cb, true);
					return;
				}
				if (command === "ping") {
					callSafely(
						cb,
						{
							gppVersion: "1.1",
							cmpStatus: "loaded",
							signalStatus: "ready",
							supportedAPIs: ["tcfeuv2", "usnat"],
						},
						true,
					);
					return;
				}
				if (command === "getGPPData") {
					callSafely(
						cb,
						{ gppString: "", applicableSections: [], sections: {} },
						true,
					);
					return;
				}
				if (command === "addEventListener") {
					callSafely(
						cb,
						{
							eventName: "listenerRegistered",
							listenerId: Math.random().toString(36).slice(2),
						},
						true,
					);
					return;
				}
				if (command === "removeEventListener") {
					callSafely(cb, true);
					return;
				}
				callSafely(cb, undefined, false);
			};
		}
	} catch {
		// A page script already defined these APIs read-only: keep theirs, the demo works without ours
	}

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
			} catch {
				// Any frame may post anything: a message that is not a TCF call is not ours to answer
			}
		});
	} catch {
		// No locator frame (document without <head>): sync scripts then skip consent, as before
	}
})();

/* ───────────────────── containers provided by React ───────────────────── */

/** The «No ad right now» bar, the module's or AdSlot's. */
function isBar(el) {
	return Array.from(el.children).some(
		(child) => child.dataset?.adFallback !== undefined,
	);
}

/**
 * The empty bar keeps the page it was drawn on (AdSlot's bar does the same). A bar drawn on this
 * page stays for the rest of the page view: wiping it would let the next auction put a late ad
 * there, and an inline slot's slim bar would grow back, moving the page (AFE-R79). Another page
 * gets a new chance at an ad: its slot counts as empty (`needsAd`), but the bar stays until that
 * auction really starts (`ensurePlaceholder` clears it), so a Prebid that cannot load or an
 * auction queued behind another never leaves a blank box.
 */
function isOtherPageBar(el) {
	return Array.from(el.children).some(
		(child) =>
			child.dataset?.adFallback !== undefined &&
			child.dataset.adFallback !== location.pathname,
	);
}

function ensureContainers() {
	const grab = (id) => {
		const el = document.getElementById(id);
		if (!el) return null;

		el.classList?.add("ads-slot");
		if (!el.style.position || el.style.position === "static") {
			el.style.position = "relative";
		}
		el.style.overflow = "hidden";

		if (
			el.childNodes?.length === 1 &&
			el.textContent?.trim().length &&
			!isBar(el)
		) {
			el.innerHTML = "";
		}
		return el;
	};

	const topAdtelligent = grab(TOP_SLOT_ID);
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
 * No bid (or a winner without markup): a labelled bar styled with the page's tokens, instead of a
 * striped "house" creative. An inline slot shrinks to a slim bar. The top banner sits above the
 * content, so its bar keeps the reserved banner size and the page under it never moves; a
 * winner of another size may have been sized into the slot first.
 */
export function renderEmptySlot(unitId) {
	const el = document.getElementById(unitId);
	if (!el) return;
	const box = document.createElement("div");
	box.className =
		"flex h-full w-full items-center justify-center text-xs text-muted";
	box.dataset.adFallback = location.pathname;
	box.textContent = EMPTY_SLOT_TEXT;
	if (unitId === TOP_SLOT_ID) {
		setSlotSize(el, topBannerSizes(window.innerWidth)[0]);
	} else {
		// The slim bar's height includes its frame
		el.style.boxSizing = "border-box";
		el.style.height = `${EMPTY_SLOT_HEIGHT_PX}px`;
		el.style.minHeight = `${EMPTY_SLOT_HEIGHT_PX}px`;
	}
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
/** The config is applied once, even when a retry queues it again behind a stuck first try. */
let _prebidConfigured = false;

/**
 * How long a loaded Prebid may take to run its queue. It normally runs within one tick; after
 * this the page would look stuck, so the call fails and the next one retries the setup.
 * Every wait starts after the Prebid script has loaded (`ensurePrebid` awaits it first), so a
 * slow download of the build does not count against it.
 */
export const PREBID_QUEUE_TIMEOUT_MS = 5000;

function pbjsQueueFlush() {
	w.pbjs = w.pbjs || { que: [] };
	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error("Prebid queue did not run")),
			PREBID_QUEUE_TIMEOUT_MS,
		);
		w.pbjs.que.push(() => {
			clearTimeout(timer);
			resolve();
		});
	});
}

export async function ensurePrebid() {
	if (_prebidReady) return;
	if (_prebidPromise) return _prebidPromise;

	_prebidPromise = (async () => {
		w.pbjs = w.pbjs || { que: [] };

		if (!w.pbjs.libLoaded) await loadScript(PREBID_SRC, "pbjs-lib");

		w.pbjs.que.push(() => {
			if (_prebidConfigured) return;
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
				floors: {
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
				// Page and section change between pages: each auction sends its own (`pageOrtb2`)
				ortb2: { site: { domain: location.hostname || "localhost" } },
			});
			// Only after it applied: a throwing setConfig leaves the retry to apply it
			_prebidConfigured = true;
		});

		await pbjsQueueFlush();
		_prebidReady = true;
	})().catch((err) => {
		_prebidPromise = null;
		throw err;
	});

	return _prebidPromise;
}

/* ─────────────────────────────────── GPT ───────────────────────────────── */

let _gptPromise = null;
async function ensureGpt() {
	if (!USE_GAM) return;
	if (w.googletag?.apiReady) return;
	if (_gptPromise) return _gptPromise;
	w.googletag = w.googletag || { cmd: [] };
	_gptPromise = loadScript(GPT_SRC, "gpt-lib").catch((err) => {
		_gptPromise = null;
		throw err;
	});
	return _gptPromise;
}
/** GPT caps a key-value at 40 characters. */
const SECTION_MAX_LENGTH = 40;

/**
 * The page's section for the ad server: `/` → `home`, `/ads/demo/` → `ads_demo`. Lowercase
 * Latin letters and digits only, at most 40 characters (GPT's limit for a value).
 */
export function currentSection(pathname = location.pathname) {
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// A broken escape: keep the raw path, the cleanup below still applies
	}
	const section = path
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, SECTION_MAX_LENGTH)
		.replace(/_+$/, "");
	return section || "home";
}

/** Prebid first-party data for this auction's page; merged over the one-time config. */
function pageOrtb2() {
	return {
		site: { page: location.href, ext: { data: { section: currentSection() } } },
	};
}

/**
 * GPT slot per element id, with the element it was defined for. React mounts a new element
 * with the same id after a route change, so the id alone cannot tell whether a slot is current.
 */
const _gptSlots = new Map();

function isCurrentGptSlot(id) {
	const entry = _gptSlots.get(id);
	return (
		!!entry && entry.el.isConnected && entry.el === document.getElementById(id)
	);
}

/** Slots whose element left the page or was replaced: destroyed, so GPT never refreshes them. */
function destroyStaleGptSlots() {
	const stale = [];
	for (const [id, entry] of _gptSlots) {
		if (isCurrentGptSlot(id)) continue;
		_gptSlots.delete(id);
		stale.push(entry.slot);
	}
	if (!stale.length) return;
	try {
		w.googletag.destroySlots(stale);
	} catch (err) {
		logAuctionError(err);
	}
}

/** The current GPT slots of these codes; slots without GPT (Prebid only) are left out. */
function gptSlotsFor(codes) {
	return codes.filter(isCurrentGptSlot).map((id) => _gptSlots.get(id).slot);
}

/**
 * AdSlot's cleanup calls this with the slot's id. It destroys every GPT slot whose element is
 * gone or replaced, not "the slot with this id": AdSlot cleans up in a passive effect, which runs
 * after React removed the element, and GPT runs commands later still, when a new element with
 * the same id may already be defined. A slot whose element is still on the page (its sizes
 * changed) is kept. A missed unmount is caught before the next slots are defined.
 */
export function unmount(_id) {
	if (!USE_GAM || !w.googletag?.cmd) return;
	w.googletag.cmd.push(destroyStaleGptSlots);
}

function applyNetworkTargeting() {
	if (!USE_GAM) return;
	w.googletag.cmd.push(() => {
		const pubads = w.googletag.pubads();
		pubads.setTargeting("site", location.hostname || "localhost");
		pubads.setTargeting("env", import.meta.env.MODE || "dev");
		pubads.setTargeting("prebid", "1");
		try {
			pubads.setRequestNonPersonalizedAds(1);
		} catch {
			// Older GPT builds lack this call; ads are then personalised by GPT's own default
		}
	});
}
function defineGptSlots({ topAdtelligent, leftAdtelligent, rightBidmatic }) {
	if (!USE_GAM) return;
	w.googletag.cmd.push(() => {
		const pubads = w.googletag.pubads();
		// Page-wide setup and the render listener: once, however many times slots are added
		if (!w.__ads.gptConfigured) {
			w.__ads.gptConfigured = true;
			pubads.disableInitialLoad?.();
			pubads.enableSingleRequest?.();
			pubads.setCentering?.(true);
			pubads.addEventListener("slotRenderEnded", (ev) => {
				const id = ev.slot.getSlotElementId();
				// A late event for a destroyed slot: the element with this id is a new one now
				if (!isCurrentGptSlot(id) || _gptSlots.get(id).slot !== ev.slot) return;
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
		}

		destroyStaleGptSlots();

		const added = [];
		const define = (node, path, sizes, pos) => {
			if (!node || isCurrentGptSlot(node.id)) return;
			const s = w.googletag.defineSlot(path, sizes, node.id);
			if (!s) return;
			s.addService(pubads);
			s.setTargeting("pos", pos);
			_gptSlots.set(node.id, { slot: s, el: node });
			added.push(node.id);
		};
		define(
			topAdtelligent,
			"/1234567/ad-top",
			topBannerSizes(window.innerWidth),
			"top",
		);
		define(leftAdtelligent, "/1234567/ad-side", SIDE_SIZES, "side");
		define(rightBidmatic, "/1234567/ad-side", SIDE_SIZES, "side");

		for (const id of added) w.googletag.display(id);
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
		if (
			code === "adtelligent" ||
			code === BIDMATIC_ALIAS ||
			code === POKH_ALIAS
		) {
			const p = { aid: ADTELLIGENT_AID };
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

/**
 * Renderable bids for one slot. Prebid keeps the bids of every finished auction in its cache,
 * so with `auctionId` only this auction's bids count: an older (maybe expired) bid never wins
 * after a Refresh. Without it (a direct call from outside an auction) every cached bid counts.
 */
function getBidsForCode(code, auctionId) {
	try {
		const resp = w.pbjs.getBidResponsesForAdUnitCode?.(code) || {};
		if (!Array.isArray(resp.bids)) return [];
		// A bid that cannot be shown must not win a slot a renderable bid could fill
		return resp.bids.filter(
			(b) => isRenderableBid(b) && (!auctionId || b.auctionId === auctionId),
		);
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
 * End state for slots with no winner: Adtelligent's bid if it answered, otherwise the
 * empty bar. Every slot of an auction ends here or in renderDirect, never as a blank box.
 */
export function finishWithoutWinner(codes, auctionId) {
	for (const code of codes) {
		// A creative already on the page (same adId) is not shown in a second slot
		const adtBid = getBidsForCode(code, auctionId).find(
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

/** The slot code and the one size the own ad server is asked for. */
function directSoldSlot(u) {
	return [u.code, (u.mediaTypes?.banner?.sizes || SIDE_SIZES)[0]];
}

function directSoldKey(u) {
	const [code, [width, height]] = directSoldSlot(u);
	return `${code}|${width}x${height}`;
}

/** Asks our own ad server for a line item per slot, in the one size the slot requests. */
function lookupDirectSold(units) {
	return fetchDirectSoldForSlots(units.map(directSoldSlot));
}

/**
 * How long an early answer stays good. Older (Prebid took that long to download), its line item
 * may be paused or over its cap by now, so the auction asks again.
 */
export const EARLY_ANSWER_MAX_AGE_MS = 10_000;

/**
 * The boot's early answer where it asked for the same slot in the same size; a fresh request
 * for the rest (a slot that mounted meanwhile, a top banner whose size changed).
 */
async function directSoldFor(units, early) {
	if (!early || Date.now() - early.askedAt > EARLY_ANSWER_MAX_AGE_MS) {
		return lookupDirectSold(units);
	}
	const missing = units.filter((u) => !early.keys.has(directSoldKey(u)));
	const [known, fresh] = await Promise.all([
		early.answer,
		missing.length ? lookupDirectSold(missing) : new Map(),
	]);
	const missingCodes = new Set(missing.map((u) => u.code));
	return new Map([
		...[...known].filter(([code]) => !missingCodes.has(code)),
		...fresh,
	]);
}

/** Bids per slot, read right away: once the handler awaits, Prebid may start the next auction. */
function snapshotBids(adUnitCodes, auctionId) {
	return new Map(
		adUnitCodes.map((code) => [code, getBidsForCode(code, auctionId)]),
	);
}

/**
 * @param {Map<string, object>} directSold own ad server winners per slot code
 * @param {Map<string, object[]>} bidsByCode this auction's bids, captured before any await
 */
function chooseWinners(adUnitCodes, directSold, bidsByCode) {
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
	// The visitor switched pages mid-auction: the slot is gone, nothing to render
	if (!el) return;

	w.__ads.rendered[id] = false;

	const W = Number(winner.width || winner.size?.[0] || 300);
	const H = Number(winner.height || winner.size?.[1] || 250);

	if (!el.style.position || el.style.position === "static")
		el.style.position = "relative";
	el.style.overflow = "hidden";
	setSlotSize(el, [W, H]);
	removePlaceholder(id);

	el.replaceChildren();

	// No markup and no usable ad URL: an honest empty slot instead of an empty frame
	if (!isRenderableBid(winner)) {
		renderEmptySlot(id);
		return;
	}

	const ifr = createAdFrame(winner, W, H);
	el.appendChild(ifr);
	// Registered at once, not on `rendered`: the duplicate guard must see a creative that is still
	// loading, so a second slot in the same pass cannot pick it too
	if (winner.adId) w.__ads.renderedByAdId.add(winner.adId);

	if (!hasMarkup(winner)) {
		// An adUrl frame is the bidder's own page: it cannot report back, so it counts at once
		markRendered(id, winner);
		return;
	}

	// While the frame loads, the slot counts as filled (`hasAd`), so a fill-empty pass skips it;
	// a timeout turns it into the empty bar, which a later pass may fill. A new auction's
	// `resetRenderFlags` does not cancel a pending frame that is still current: its `rendered`
	// still counts once, because that creative is what the slot shows.
	// Late answers of a frame that a newer render (or a page switch) already replaced change nothing
	const isCurrent = () =>
		ifr.isConnected && document.getElementById(id)?.contains(ifr) === true;
	connectAdFrame(ifr, `${AD_DOC_HEAD}${winner.ad}`, {
		onRendered: () => {
			if (isCurrent()) markRendered(id, winner);
		},
		onTimeout: () => {
			if (!isCurrent()) return;
			if (winner.adId) w.__ads.renderedByAdId.delete(winner.adId);
			renderEmptySlot(id);
		},
	});
}

function markRendered(id, winner) {
	w.__ads.rendered[id] = true;
	reportWin(winner);
}

/* ────────────────────────────────── wins ───────────────────────────────── */

/** Limits of the backend's analytics schema: one event outside them fails the whole batch. */
export const WIN_LIMITS = Object.freeze({
	maxCpm: 1000,
	maxAdUnitCode: 128,
	maxBidder: 64,
	maxCreativeId: 128,
});
const CURRENCY_CODE = /^[A-Z]{3}$/;

/** First `max` characters by code point: a cut never splits an emoji into a lone surrogate. */
function clip(value, max) {
	return Array.from(String(value ?? ""))
		.slice(0, max)
		.join("");
}
const DEFAULT_CURRENCY = "USD";
/** The adapter name Prebid's own events carry in the backend stats. */
const PREBID_ADAPTER = "prebid";

/**
 * A rendered winner as one analytics event. Own ad server bids carry only `bidderCode`, and
 * every field is kept inside the backend's limits (CPM 0..1000, three-letter currency, short
 * strings), because the backend rejects the whole batch for one bad event.
 */
export function winPayload(winner) {
	// Same order as pickWinner: own ad server bids carry only `bidderCode`
	const bidder = clip(winner.bidderCode || winner.bidder, WIN_LIMITS.maxBidder);
	const cpm = Number(winner.cpm);
	const cur = String(winner.currency ?? winner.cur ?? "").toUpperCase();
	return {
		adUnitCode: clip(winner.adUnitCode, WIN_LIMITS.maxAdUnitCode),
		bidder,
		adapter: bidder === OWN_AD_SERVER ? OWN_AD_SERVER : PREBID_ADAPTER,
		cpm: Number.isFinite(cpm)
			? Math.min(Math.max(cpm, 0), WIN_LIMITS.maxCpm)
			: 0,
		cur: CURRENCY_CODE.test(cur) ? cur : DEFAULT_CURRENCY,
		creativeId: clip(winner.creativeId, WIN_LIMITS.maxCreativeId),
	};
}

/**
 * Our renderer, not Prebid's, puts the winner on the page, so Prebid never emits `bidWon` for
 * it. Each ad that reaches a slot is reported here instead: once to Ad Demo's table (the
 * `ads:prebid` log) and once to the backend stats. Every slot reaches `renderDirect` at most
 * once per auction, so this runs once per slot per auction.
 */
function reportWin(winner) {
	const payload = winPayload(winner);
	// Ad Demo keys its rows by bidder, so the log entry has no `adapter`
	logEvent("hb:bidWon", {
		adUnitCode: payload.adUnitCode,
		bidder: payload.bidder,
		cpm: payload.cpm,
		currency: payload.cur,
		auctionId: winner.auctionId,
		source: "adtell-render",
	});
	try {
		w.__analytics?.bidWon?.(payload);
	} catch {
		// Reporting must never break the ad on the page
	}
}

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

/* ───────────────────────────── public API ──────────────────────────────── */

/** How many idle ticks `initAds` waits for React to mount the slot containers. */
const SLOT_WAIT_TRIES = 10;

let _readyPromise = null;
/** Set once `ensureAdsReady` has finished: from then on no auction waits for Prebid's download. */
let _adsReady = false;
/** An early `/api/bid` of a boot that still waits for Prebid: a second boot meanwhile asks none. */
let _earlyLookupPending = false;

/**
 * Prebid, GPT and the event hooks: set up once per page, but only when a slot first
 * needs them. A page opened without slots (sign-in, Stats) must not use this up, or slots that
 * mount later (Ad Demo after a hard reload) would get an auction without event hooks.
 */
function ensureAdsReady() {
	_readyPromise ??= (async () => {
		await ensurePrebid();
		await pbjsQueueFlush();
		await pbjsQueueFlush();
		await ensureGpt();
		hookPrebidEvents();
		applyNetworkTargeting();
		_adsReady = true;
	})().catch((err) => {
		// A failed load (offline, blocked script) may be retried by the next call
		_readyPromise = null;
		throw err;
	});
	return _readyPromise;
}

/** Fills the slot containers on the page now; safe to call again whenever new slots mount. */
export async function initAds() {
	let slots = ensureContainers();
	for (let tries = 0; !hasAny(slots) && tries < SLOT_WAIT_TRIES; tries++) {
		await new Promise((r) =>
			"requestIdleCallback" in window
				? requestIdleCallback(r)
				: setTimeout(r, 50),
		);
		slots = ensureContainers();
	}
	if (!hasAny(slots)) return;

	// Before the first await: two boots at once must not both ask
	const early = startEarlyLookup();
	try {
		await ensureAdsReady();
	} finally {
		if (early) _earlyLookupPending = false;
	}
	defineGptSlots(slots);

	// Only the slots that need an ad (`needsAd`): a slot showing one must not be filled twice
	await runAuction({ fillEmpty: true, early });
}

/**
 * While Prebid still downloads, the own ad server can already answer for the slots on the page,
 * so the first auction does not wait for both one after the other (AFE-R76). Only before Prebid
 * is ready, only for slots with nothing shown yet, and only one boot at a time; the answer goes to this
 * boot's own auction, never to a later one. When that auction does not run (another one holds
 * the guard, or the slots got an ad meanwhile), the request is simply unused: at most one per
 * slot, on the first boot only.
 * @returns {{ keys: Set<string>, askedAt: number, answer: Promise<Map<string, object>> } | null}
 */
function startEarlyLookup() {
	if (_adsReady || _earlyLookupPending) return null;
	let units;
	try {
		// Not `needsAd`: another page's bar before Prebid is ready means an earlier load failed or
		// is very slow; do not spend a request on it (the auction asks by itself)
		units = makeAdUnits(ensureContainers()).filter(
			(u) => !hasAd(document.getElementById(u.code)),
		);
	} catch {
		// The auction builds its units again and reports there
		return null;
	}
	if (!units.length) return null;
	_earlyLookupPending = true;
	return {
		keys: new Set(units.map(directSoldKey)),
		askedAt: Date.now(),
		answer: lookupDirectSold(units),
	};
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

let _auctionInFlight = false;
/** A call that came while an auction ran: one more auction runs right after it (new slots). */
let _rerunRequested = false;
/** One of the waiting calls asked for every slot (Start, Refresh), not only the empty ones. */
let _rerunFull = false;
let _auctionWatchdog;
/** Each auction's id: a late answer from an older auction must not end the current one. */
let _auctionSeq = 0;
/** Programmatic bids that arrive just after the first pass still get a chance. */
export const LATE_PASS_MS = 250;
/** Room for a Prebid queue that runs `requestBids` late (up to about 4 s) or a slow device. */
const WATCHDOG_SPARE_MS = 2450;
/**
 * If the auction never reports back (Prebid threw inside its queue), the guard still opens.
 * The bidders and the own ad server request run at the same time, so the longer of the two,
 * then the GPT delay and the late pass, plus room to spare: an upper bound, not a sum of waits.
 */
export const AUCTION_WATCHDOG_MS =
	Math.max(BIDDER_TIMEOUT, REQUEST_TIMEOUT_MS) +
	GPT_SAFE_FALLBACK_DELAY +
	LATE_PASS_MS +
	WATCHDOG_SPARE_MS;

/** Prebid's auction ids are UUIDs (bidders see them); the sequence number is only a fallback. */
function newAuctionId(seq) {
	return w.crypto?.randomUUID?.() ?? `adtell-auction-${seq}-${Date.now()}`;
}

function startAuction() {
	const id = ++_auctionSeq;
	_auctionInFlight = true;
	clearTimeout(_auctionWatchdog);
	_auctionWatchdog = setTimeout(() => finishAuction(id), AUCTION_WATCHDOG_MS);
	return id;
}

/** Ends auction `id` once; a call that waited for it starts the next one (a full auction). */
function finishAuction(id) {
	if (!_auctionInFlight || id !== _auctionSeq) return;
	_auctionInFlight = false;
	clearTimeout(_auctionWatchdog);
	if (_rerunRequested) {
		const fillEmpty = !_rerunFull;
		_rerunRequested = false;
		_rerunFull = false;
		runAuction({ fillEmpty }).catch(logAuctionError);
	}
}

function resetRenderFlags(codes) {
	if (!codes) return;
	codes.forEach((c) => {
		w.__ads.rendered[c] = false;
	});
}

/**
 * One auction's renderer: draws each slot at most once, whichever pass reaches it first (our own
 * line item as soon as it is in, then the bids, then the late pass), so a slot is drawn and
 * counted as a win once per auction. `drawn` holds this auction's codes that already got a winner.
 * A draw that throws leaves its slot as the empty bar (never a blank box) and the others still draw.
 * Returns the codes drawn without an error.
 */
function drawOncePer(drawn) {
	return (winners) => {
		const done = [];
		for (const wb of winners) {
			const code = String(wb.adUnitCode || "");
			if (drawn.has(code)) continue;
			drawn.add(code);
			try {
				renderDirect(wb);
				done.push(code);
			} catch (err) {
				logAuctionError(err);
				// The creative never showed: another slot may still use it
				if (wb.adId) w.__ads.renderedByAdId.delete(wb.adId);
				renderEmptySlot(code);
			}
		}
		return done;
	};
}

/**
 * Late winners without repeats (a late pass can return one bid twice). The slots left out are
 * then finished from this list, so none stays a blank box.
 */
function uniqueByAdId(winners) {
	const seen = new Set();
	return winners.filter((wb) => {
		if (!wb.adId) return true;
		if (seen.has(wb.adId)) return false;
		seen.add(wb.adId);
		return true;
	});
}

/**
 * Whether a slot already shows something: an ad frame, a creative or the empty bar. Only the
 * module's empty placeholder (or nothing) means the slot still needs an ad; AdSlot's fallback
 * timer uses the same rule. An auction also refills another page's bar (`needsAd`).
 */
function hasAd(el) {
	if (!el) return true;
	return Array.from(el.children).some(
		(child) =>
			!child.classList.contains("ads-placeholder") &&
			!isEmptyGptContainer(child),
	);
}

/** A slot an auction should fill: nothing shown yet, or the bar of another page. */
function needsAd(el) {
	if (!el) return false;
	return !hasAd(el) || isOtherPageBar(el);
}

/** GPT's own box, added on `display()` before any ad: it holds an ad only once it has a frame. */
const GPT_CONTAINER_PREFIX = "google_ads_iframe_";
function isEmptyGptContainer(child) {
	return (
		child.id.startsWith(GPT_CONTAINER_PREFIX) && !child.querySelector("iframe")
	);
}

/** GPT's section for this auction's page (site, env and prebid are set once). */
function applyPageTargeting() {
	if (!USE_GAM) return;
	w.googletag.cmd.push(() => {
		w.googletag.pubads().setTargeting("section", currentSection());
	});
}

function logAuctionError(err) {
	logEvent("hb:auctionError", { message: String(err) });
}

/**
 * One auction for `initAds`, `requestAndDisplay` and `refreshAds`, behind one guard: a call
 * while an auction runs is queued (never dropped, never run in parallel), and every end path
 * releases it. Queued calls merge into one re-run: of every slot if any of them asked for every
 * slot, otherwise of the slots that need an ad (`needsAd`). A queued `refreshAds` becomes a plain full auction
 * and loses its `codes` list (no caller passes one today).
 *
 * `fillEmpty`: only slots that need an ad (`needsAd`), decided here (after the guard) so a queued call sees
 * the page as it is when it runs. With nothing to fill, no auction runs and none is counted.
 *
 * `early`: the boot's own `/api/bid` answer, asked while Prebid loaded (`startEarlyLookup`).
 */
async function runAuction({
	adUnits,
	codes: onlyCodes,
	refresh = false,
	fillEmpty = false,
	early = null,
}) {
	await ensureAdsReady();
	await pbjsQueueFlush();
	await pbjsQueueFlush();

	if (_auctionInFlight) {
		// Slots that mounted meanwhile (another shell, Ad Demo) need this auction
		_rerunRequested = true;
		if (!fillEmpty) _rerunFull = true;
		return;
	}

	const allUnits = adUnits || makeAdUnits(ensureContainers());
	const units = fillEmpty
		? allUnits.filter((u) => needsAd(document.getElementById(u.code)))
		: allUnits;
	const codes = onlyCodes || units.map((u) => u.code);
	if (!codes.length) return;

	const id = startAuction();
	const auctionId = newAuctionId(id);

	try {
		applyPageTargeting();
		resetRenderFlags(codes);

		if (!refresh) {
			for (const u of units) {
				const first = (u.mediaTypes?.banner?.sizes || [[300, 250]])[0];
				ensurePlaceholder(u.code, first);
			}
		}

		// The boot's early answer is taken only here, past the guard: a queued call drops it
		const directSold = directSoldFor(units, early);
		const drawn = new Set();
		const drawOnce = drawOncePer(drawn);
		// Prebid answered after the watchdog and a newer auction already runs: its slots are not ours
		const isSuperseded = () => id !== _auctionSeq;

		// Our own line item always wins its slot (`pickWinner`), so it is drawn as soon as it is in,
		// not after the bidders' timeout. With GAM, GPT's refresh goes first, so the bids path draws.
		if (!USE_GAM) {
			directSold
				.then((sold) => {
					// A failed or timed-out auction's answer must not draw over a newer one
					if (id !== _auctionSeq || !_auctionInFlight) return;
					const own = codes.map((code) => sold.get(code)).filter(Boolean);
					if (!own.length) return;
					const shown = drawOnce(own);
					if (shown.length)
						logEvent("hb:directSold:shown", { adUnitCodes: shown });
				})
				.catch(logAuctionError);
		}

		const onBids = async () => {
			const bidsByCode = snapshotBids(codes, auctionId);
			const sold = await directSold;
			if (isSuperseded()) return;
			// Slots our own line item already filled are done; the bids decide only the rest
			const rest = codes.filter((code) => !drawn.has(code));
			if (!rest.length) {
				finishAuction(id);
				return;
			}
			const winners = chooseWinners(rest, sold, bidsByCode);
			// Slots still without a winner (programmatic bids often arrive a moment later)
			const pending = slotsWithoutWinner(rest, winners);

			if (winners.length) {
				logEvent("hb:bidsBackHandler", { adUnitCodes: rest, winners });
				if (USE_GAM && w.googletag?.apiReady) {
					w.pbjs.setTargetingForGPTAsync?.(codes);
					w.googletag.cmd.push(() => {
						// Only this auction's slots that are still on the page
						const slots = gptSlotsFor(codes);
						if (slots.length) w.googletag.pubads().refresh(slots);
					});
					setTimeout(() => {
						try {
							if (isSuperseded()) return;
							drawOnce(winners);
						} catch (err) {
							logAuctionError(err);
						} finally {
							if (!pending.length) finishAuction(id);
						}
					}, GPT_SAFE_FALLBACK_DELAY);
				} else {
					drawOnce(winners);
					if (!pending.length) finishAuction(id);
				}
				if (!pending.length) return;
			}

			setTimeout(async () => {
				try {
					if (isSuperseded()) return;
					const late = uniqueByAdId(
						chooseWinners(
							pending,
							await directSold,
							snapshotBids(pending, auctionId),
						),
					);
					if (late.length) {
						logEvent("hb:bidsBackHandler:late", {
							adUnitCodes: pending,
							winners: late,
						});
						drawOnce(late);
					} else {
						logEvent("hb:bidsBackHandler:none", { adUnitCodes: pending });
					}
					// Slots the late pass did not fill must not stay as blank boxes
					finishWithoutWinner(slotsWithoutWinner(pending, late), auctionId);
				} catch (err) {
					logAuctionError(err);
				} finally {
					finishAuction(id);
				}
			}, LATE_PASS_MS);
		};

		w.pbjs.que.push(() => {
			try {
				w.pbjs.removeAdUnit?.();
			} catch (err) {
				// Old units stay registered; the new ones are added anyway
				logAuctionError(err);
			}
			w.pbjs.addAdUnits?.(units);
			logEvent("hb:addAdUnits", units);

			w.pbjs.requestBids?.({
				adUnitCodes: codes,
				// Prebid puts this id on every bid of this auction (checked live 09.12)
				auctionId,
				timeout: BIDDER_TIMEOUT,
				ortb2: pageOrtb2(),
				bidsBackHandler: () =>
					onBids().catch((err) => {
						logAuctionError(err);
						finishAuction(id);
					}),
			});
		});
	} catch (err) {
		finishAuction(id);
		throw err;
	}
}

/** A full auction for the slots on the page (or the given units). */
export function requestAndDisplay(adUnits) {
	return runAuction({ adUnits });
}

/** A new auction for the same slots; one clicked during an auction runs right after it. */
export function refreshAds(codes) {
	return runAuction({ codes, refresh: true });
}

export default {
	initAds,
	requestAndDisplay,
	refreshAds,
	mount: initAds,
	unmount,
};
