import { ANALYTICS_EVENTS as ENDPOINT } from "@/config/analytics";

/** Queue timing and size. The backend takes ≤ 50 events (keep BATCH_MAX ≤ 50) and ≤ 64 KB per request. */
const FLUSH_MS = 1500;
const BATCH_MAX = 50;
/**
 * Bytes per request. Browsers share about 64 KB between all keepalive requests (fetch and beacon)
 * in flight on a page; half of it leaves room for a beacon next to a fetch and for other scripts.
 */
const SOFT_PAYLOAD_LIMIT = 32 * 1024;
/** Events kept while the backend fails (10 full batches); the oldest are dropped first. */
const MAX_QUEUED_EVENTS = 500;
/** Backoff after a failed send: 2 s, 4 s, 8 s, then 10 s between retries. */
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 10_000;
/** A request that has not answered by then is aborted and retried, so a flush never hangs. */
const SEND_TIMEOUT_MS = 10_000;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR_MIN = 500;
/** A session id is renewed 30 minutes after it was created. */
export const SESSION_TTL_MS = 30 * 60 * 1000;
/** localStorage: the random visitor id sent with every event. */
export const UID_KEY = "uid";
/** sessionStorage: the random id of one visit (`SESSION_TTL_MS`). */
export const SID_KEY = "sid";
/** JSON array overhead when sizing a batch: `[]`, and one comma between events. */
const EMPTY_JSON_ARRAY_BYTES = 2;
const JSON_COMMA_BYTES = 1;

/**
 * Mirror of the backend's `AnalyticsEventSchema` (addtell-parser/backend
 * src/modules/analytics/schemas.ts). The backend strips every other field, and one field
 * outside these bounds makes it reject the whole batch, so events are cut to this shape here.
 * A new field goes into the backend schema first, then here.
 */
const EVENT_NAME = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_URL_CHARS = 2048;
const MAX_ID_CHARS = 64;
const MAX_AD_UNIT_CHARS = 128;
const MAX_CREATIVE_ID_CHARS = 128;
const MAX_CPM = 1000;
const MAX_ADOMAINS = 10;
const MAX_DOMAIN_CHARS = 253;

/** The `adapter` every relayed Prebid event carries; Stats names it (`PREBID_ADAPTER` in `src/config/analytics.ts`). */
export const PREBID_ADAPTER = "prebid";

/**
 * The Prebid events relayed to the backend. With `pageLoad` and `adModuleLoad`, the only names
 * it stores: any other name still gets 204 but is dropped.
 */
export const PREBID_EVENTS = [
	"auctionInit",
	"auctionEnd",
	"bidRequested",
	"bidResponse",
	"noBid",
	"bidderDone",
	"bidderError",
	"bidTimeout",
	"setTargeting",
	"bidWon",
	"adRenderSucceeded",
	"adRenderFailed",
];

const Q = [];
let T = null;
let backoffMs = 0;
let flushing = false;
let flushAgain = false;
let started = false;

/** A string cut to `max` characters (code points, as the backend counts them). */
function text(value, max) {
	if (typeof value !== "string") return undefined;
	if (value.length <= max) return value;
	return Array.from(value).slice(0, max).join("");
}

function creativeIdOf(value) {
	if (typeof value === "number")
		return Number.isFinite(value) ? value : undefined;
	return text(value, MAX_CREATIVE_ID_CHARS);
}

function cpmOf(value) {
	return typeof value === "number" &&
		Number.isFinite(value) &&
		value >= 0 &&
		value <= MAX_CPM
		? value
		: undefined;
}

function currencyOf(ev) {
	// Prebid bids carry `currency`; our own events carry `cur`
	return [ev.currency, ev.cur].find(
		(c) => typeof c === "string" && CURRENCY.test(c),
	);
}

function adomainOf(value) {
	if (!Array.isArray(value)) return undefined;
	return value
		.filter((d) => typeof d === "string")
		.slice(0, MAX_ADOMAINS)
		.map((d) => text(d, MAX_DOMAIN_CHARS));
}

/** The event as the backend accepts it, or null when its name would fail the batch. */
function toWireEvent(ev) {
	if (typeof ev.event !== "string" || !EVENT_NAME.test(ev.event)) return null;
	const fields = {
		event: ev.event,
		adapter: text(ev.adapter, MAX_ID_CHARS),
		adUnitCode: text(ev.adUnitCode, MAX_AD_UNIT_CHARS),
		bidder: text(ev.bidder, MAX_ID_CHARS),
		creativeId: creativeIdOf(ev.creativeId),
		cpm: cpmOf(ev.cpm),
		cur: currencyOf(ev),
		uid: text(ev.uid, MAX_ID_CHARS),
		sid: text(ev.sid, MAX_ID_CHARS),
		page: text(ev.page, MAX_URL_CHARS),
		ref: text(ev.ref, MAX_URL_CHARS),
		adomain: adomainOf(ev.adomain),
	};
	return Object.fromEntries(
		Object.entries(fields).filter(([, v]) => v !== undefined),
	);
}

function sizeOf(obj) {
	try {
		return new Blob([JSON.stringify(obj)]).size;
	} catch {
		return 0;
	}
}
/** The oldest events that fit in one request (never empty while events remain). */
function firstBatch(events) {
	const batch = [];
	let bytes = EMPTY_JSON_ARRAY_BYTES;
	for (const e of events) {
		const eBytes = sizeOf(e) + (batch.length ? JSON_COMMA_BYTES : 0);
		if (
			batch.length &&
			(batch.length >= BATCH_MAX || bytes + eBytes > SOFT_PAYLOAD_LIMIT)
		)
			break;
		batch.push(e);
		bytes += eBytes;
	}
	return batch;
}

/** Drops the oldest events beyond the cap. */
function trimQueue() {
	if (Q.length > MAX_QUEUED_EVENTS) Q.splice(0, Q.length - MAX_QUEUED_EVENTS);
}

/** Forgets a pending backoff: the next flush runs after the normal delay. */
function resetBackoff() {
	backoffMs = 0;
	clearTimeout(T);
	T = null;
}

function scheduleFlush() {
	if (T) return;
	const delay = Math.max(FLUSH_MS, backoffMs);
	T = setTimeout(() => {
		T = null;
		void flushNow();
	}, delay);
}

/**
 * Sends one batch with fetch, which tells us the status (a beacon only says it was queued).
 * "sent" also covers a batch the server rejected (4xx): it would be rejected again.
 */
async function sendBatch(batch) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
	try {
		const res = await fetch(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(batch),
			keepalive: true,
			signal: controller.signal,
		});
		return res.status === HTTP_TOO_MANY || res.status >= HTTP_SERVER_ERROR_MIN
			? "retry"
			: "sent";
	} catch {
		// Network failure or timeout
		return "retry";
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Sends the queue one batch at a time. Only the batch in flight leaves the queue, so the rest
 * stays reachable (`flushOnHide`) and a failure puts that batch back ahead of every later event.
 * Returns true when a batch failed. Delivery is at least once: a request that times out after
 * the server stored it is sent again.
 */
async function sendQueue() {
	while (Q.length > 0) {
		const batch = Q.splice(0, firstBatch(Q).length);
		if ((await sendBatch(batch)) === "retry") {
			Q.unshift(...batch);
			trimQueue();
			backoffMs = Math.min((backoffMs || BACKOFF_BASE_MS) * 2, BACKOFF_MAX_MS);
			return true;
		}
	}
	backoffMs = 0;
	return false;
}

/** One flush at a time: a call during a flush runs right after it, so order and the cap hold. */
async function flushNow() {
	if (flushing) {
		flushAgain = true;
		return;
	}
	if (Q.length === 0) return;
	flushing = true;
	let failed = false;
	try {
		failed = await sendQueue();
	} finally {
		flushing = false;
	}
	const again = flushAgain;
	flushAgain = false;
	if (Q.length === 0) return;
	if (failed) {
		// Wait the full backoff, even if a shorter flush timer was set meanwhile
		clearTimeout(T);
		T = null;
		scheduleFlush();
	} else if (again) {
		void flushNow();
	} else {
		scheduleFlush();
	}
}

/**
 * The page is being hidden or closed: the batch in flight would hold the rest of the queue until
 * it ends, and the page may be gone by then. The beacon survives the page, so it gets the queue
 * now; what it refuses stays queued for the normal flush. Events sent here can arrive before the
 * batch still in flight. A beacon cannot report a failure, so on a mere hide during a backoff
 * (the backend is failing) the queue waits for the retry; when the page is closing (`pagehide`)
 * this is the last chance, so it tries anyway.
 */
function flushOnHide(closing) {
	if (backoffMs > 0 && !closing) return;
	if (typeof navigator.sendBeacon === "function") {
		while (Q.length > 0) {
			const batch = firstBatch(Q);
			let accepted = false;
			try {
				accepted = navigator.sendBeacon(
					ENDPOINT,
					new Blob([JSON.stringify(batch)], { type: "application/json" }),
				);
			} catch {
				// Refused: kept for the fetch path below
			}
			if (!accepted) break;
			Q.splice(0, batch.length);
		}
	}
	// The beacon took everything: nothing waits for a retry, so a restored page (bfcache)
	// starts again with the normal delay
	if (Q.length === 0) resetBackoff();
	if (backoffMs === 0) void flushNow();
}

function emit(ev) {
	const own = toWireEvent(ev);
	if (!own) return;
	// Page fields fill only what the event itself did not carry as a valid value
	// (no currency default: the backend assumes USD when `cur` is missing)
	const page = toWireEvent({
		event: own.event,
		uid: getUid(),
		sid: getSid(),
		page: location.href,
		ref: document.referrer || undefined,
	});
	Q.push({ ...page, ...own });
	trimQueue();
	// While backing off, a full queue waits for the retry instead of sending at once
	if (Q.length >= BATCH_MAX && backoffMs === 0) void flushNow();
	else scheduleFlush();
}

function getUid() {
	try {
		const k = UID_KEY;
		let id = localStorage.getItem(k);
		if (!id) {
			id = crypto.randomUUID();
			localStorage.setItem(k, id);
		}
		return id;
	} catch {
		return undefined;
	}
}
function getSid() {
	try {
		const k = SID_KEY;
		const now = Date.now();
		let stored = null;
		try {
			stored = JSON.parse(sessionStorage.getItem(k) ?? "null");
		} catch {
			// Damaged JSON: handled below like a missing value
		}
		// A missing or damaged value starts a new session instead of failing on every event
		const sid =
			typeof stored?.id === "string" && Number.isFinite(stored?.ts)
				? stored
				: { id: crypto.randomUUID(), ts: now };
		if (now - sid.ts > SESSION_TTL_MS) {
			sid.id = crypto.randomUUID();
			sid.ts = now;
		}
		sessionStorage.setItem(k, JSON.stringify(sid));
		return sid.id;
	} catch {
		return undefined;
	}
}

/**
 * Relays Prebid's events. Queued on `pbjs.que`, so it runs once Prebid loads and never if it
 * does not (ads off, blocked): no polling. Prebid fills the same global object, so `onEvent`
 * is read when the callback runs, not now.
 */
function subscribeToPrebid() {
	window.pbjs = window.pbjs || {};
	window.pbjs.que = window.pbjs.que || [];
	window.pbjs.que.push(() => {
		const onEvent = window.pbjs?.onEvent;
		if (typeof onEvent !== "function") return;
		for (const name of PREBID_EVENTS) {
			onEvent.call(window.pbjs, name, (data) => {
				// Some payloads are arrays (bidTimeout); only plain objects carry fields
				const fields = data && !Array.isArray(data) ? data : {};
				emit({ ...fields, adapter: PREBID_ADAPTER, event: name });
			});
		}
	});
}

export function initAnalytics(options = {}) {
	const { enabled = true } = options;
	// Once per page: a second call (dev hot reload) would double listeners and Prebid events
	if (!enabled || started) return;
	started = true;

	emit({ event: "pageLoad" });

	window.addEventListener("pagehide", () => flushOnHide(true), {
		capture: true,
	});
	window.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") flushOnHide(false);
	});
	// The network is back: retry soon instead of waiting out a long backoff
	window.addEventListener("online", () => {
		if (Q.length === 0) return;
		resetBackoff();
		scheduleFlush();
	});

	window.__analytics = {
		// The ad module calls it once per page, when it is ready for the first auction
		adModuleLoad() {
			emit({ event: "adModuleLoad" });
		},
		// Our renderer, not Prebid's, shows the winner, so it reports wins itself
		// (`adWins.js` `reportWin`)
		bidWon(extra = {}) {
			emit({ ...extra, event: "bidWon" });
		},
	};

	subscribeToPrebid();
}

/** Queues a custom event. The backend stores only `pageLoad`, `adModuleLoad` and `PREBID_EVENTS`; other names are dropped. */
export function track(name, payload = {}) {
	emit({ ...payload, event: String(name) });
}
