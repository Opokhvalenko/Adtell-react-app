import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Longer than the module's flush delay and its first backoff step. */
const FLUSH_WAIT_MS = 2_500;

/** The module's flush delay and its first backoff step after a failed send. */
const FLUSH_MS = 1_500;
const FIRST_BACKOFF_MS = 2_000;
/** The module's longest backoff step: waiting this long always reaches the next retry. */
const MAX_BACKOFF_MS = 10_000;
/** Waits between retries while the backend keeps failing (doubling, then capped). */
const BACKOFF_STEPS_MS = [
	FIRST_BACKOFF_MS,
	2 * FIRST_BACKOFF_MS,
	4 * FIRST_BACKOFF_MS,
	MAX_BACKOFF_MS,
];
/** The module aborts a request that has not answered after this long. */
const SEND_TIMEOUT_MS = 10_000;
/** The module's batch size and the number of events it keeps while the backend fails. */
const BATCH_MAX = 50;
const MAX_QUEUED_EVENTS = 500;
/** The module's soft payload limit per request. */
const SOFT_PAYLOAD_LIMIT = 32 * 1024;

/**
 * The backend's bounds for one event (addtell-parser/backend
 * src/modules/analytics/schemas.ts). One event outside them fails the whole batch with 400.
 */
const BE = {
	fields: [
		"event",
		"adapter",
		"adUnitCode",
		"bidder",
		"creativeId",
		"cpm",
		"cur",
		"uid",
		"sid",
		"page",
		"ref",
		"adomain",
	],
	eventName: /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/,
	currency: /^[A-Z]{3}$/,
	maxUrl: 2048,
	maxCpm: 1000,
	maxAdomains: 10,
} as const;

/** The 12 Prebid events the module relays. */
const RELAYED_EVENTS = 12;

type SentEvent = Record<string, unknown>;

const mockFetch = vi.fn();

function sentRecords(): SentEvent[] {
	return mockFetch.mock.calls.flatMap(
		([, init]) => JSON.parse(String(init.body)) as SentEvent[],
	);
}

function sentEvents(): string[] {
	return sentRecords().map((e) => String(e.event));
}

/** The events of each request, in order. */
function sentBatchEvents(): string[][] {
	return mockFetch.mock.calls.map(([, init]) =>
		(JSON.parse(String(init.body)) as SentEvent[]).map((e) => String(e.event)),
	);
}

/** True when the backend schema would accept the event as it is. */
function fitsBackendSchema(e: SentEvent): boolean {
	const known: readonly string[] = BE.fields;
	if (!Object.keys(e).every((k) => known.includes(k))) return false;
	if (typeof e.event !== "string" || !BE.eventName.test(e.event)) return false;
	for (const k of ["page", "ref"] as const) {
		const v = e[k];
		if (v !== undefined && (typeof v !== "string" || [...v].length > BE.maxUrl))
			return false;
	}
	if (
		e.cpm !== undefined &&
		(typeof e.cpm !== "number" || e.cpm < 0 || e.cpm > BE.maxCpm)
	)
		return false;
	if (
		e.cur !== undefined &&
		(typeof e.cur !== "string" || !BE.currency.test(e.cur))
	)
		return false;
	if (
		e.adomain !== undefined &&
		(!Array.isArray(e.adomain) ||
			e.adomain.length > BE.maxAdomains ||
			!e.adomain.every((d) => typeof d === "string"))
	)
		return false;
	return true;
}

type ListenerArgs = Parameters<typeof window.addEventListener>;
const nativeAddEventListener = window.addEventListener.bind(window);
/** Window listeners each module instance added; removed after every test. */
const addedListeners: ListenerArgs[] = [];

/** A fresh module per test: the queue lives in module state. */
async function loadQueue() {
	vi.resetModules();
	vi.spyOn(window, "addEventListener").mockImplementation((...args) => {
		addedListeners.push(args);
		nativeAddEventListener(...args);
	});
	return import("../../../modules/analytics.module.js");
}

// Old module instances must not react to a later test's pagehide or visibilitychange
afterEach(() => {
	for (const [type, listener, options] of addedListeners.splice(0))
		window.removeEventListener(type, listener, options);
	vi.restoreAllMocks();
	Reflect.deleteProperty(window, "__analytics");
	Reflect.deleteProperty(window, "pbjs");
	sessionStorage.clear();
	Reflect.deleteProperty(document, "visibilityState");
});

/** Sets what `document.visibilityState` reports and fires the event. */
function setVisibility(state: DocumentVisibilityState): void {
	Object.defineProperty(document, "visibilityState", {
		configurable: true,
		get: () => state,
	});
	// As in browsers: fired at the document, bubbling up to the window
	document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}

/** A fetch answer the test resolves by hand, to keep a request in flight. */
function deferredResponse(): {
	promise: Promise<Response>;
	resolve: (r: Response) => void;
} {
	let resolve: (r: Response) => void = () => {};
	const promise = new Promise<Response>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

const ok = (): Response => new Response(null, { status: 204 });
const serverError = (): Response => new Response(null, { status: 500 });

/** Prebid stand-in that runs queued callbacks at once and records subscriptions. */
function stubPrebid(): Map<string, (data: unknown) => void> {
	const handlers = new Map<string, (data: unknown) => void>();
	vi.stubGlobal("pbjs", {
		onEvent: (name: string, fn: (data: unknown) => void) =>
			handlers.set(name, fn),
		que: { push: (fn: () => void) => fn() },
	});
	return handlers;
}

describe("analytics event queue", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
		// Force the fetch path (jsdom has no sendBeacon, but be explicit)
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("sends events to the site's own /api", async () => {
		mockFetch.mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("pageLoad");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(mockFetch.mock.calls[0][0]).toBe("/api/analytics/events");
	});

	it("drops a batch the server rejected (4xx) instead of resending it forever", async () => {
		mockFetch.mockResolvedValue(new Response(null, { status: 400 }));
		const { track } = await loadQueue();
		track("rejected");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		mockFetch.mockResolvedValue(ok());
		track("next");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS * 4);
		expect(sentEvents()).toEqual(["rejected", "next"]);
	});

	it("retries a batch after a server error", async () => {
		mockFetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
		mockFetch.mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("retried");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS * 4);
		expect(sentEvents()).toEqual(["retried", "retried"]);
	});

	it("splits a large queue into batches under the payload limit, in order", async () => {
		mockFetch.mockResolvedValue(ok());
		const { track } = await loadQueue();
		// Events near the size the backend allows (two 2,048-char URLs each)
		const names = Array.from({ length: 20 }, (_, i) => `big-${i}`);
		for (const name of names)
			track(name, { page: "p".repeat(BE.maxUrl), ref: "r".repeat(BE.maxUrl) });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		const bodies = mockFetch.mock.calls.map(([, init]) => String(init.body));
		expect(bodies.length).toBeGreaterThan(1);
		for (const body of bodies)
			expect(new Blob([body]).size).toBeLessThanOrEqual(SOFT_PAYLOAD_LIMIT);
		expect(sentEvents()).toEqual(names);
	});

	it("cuts a batch at 50 events even when they are small", async () => {
		// During a backoff small events pile up past one batch
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("first");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		for (let i = 0; i < BATCH_MAX; i++) track(`e${i}`);
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS);
		expect(sentBatchEvents().map((b) => b.length)).toEqual([1, BATCH_MAX, 1]);
	});

	it("coming online with an empty queue keeps no timer", async () => {
		mockFetch.mockResolvedValue(ok());
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		window.dispatchEvent(new Event("online"));
		expect(vi.getTimerCount()).toBe(0);
	});

	it("flushes when the browser comes back online", async () => {
		mockFetch
			.mockRejectedValueOnce(new TypeError("offline"))
			.mockResolvedValue(ok());
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		// Right after the failure the backoff is 2 s; coming online retries after the normal 1.5 s
		window.dispatchEvent(new Event("online"));
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(sentEvents()).toEqual(["pageLoad", "pageLoad"]);
	});

	it("retries a throttled batch (429) only after the backoff", async () => {
		mockFetch.mockResolvedValueOnce(new Response(null, { status: 429 }));
		mockFetch.mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("throttled");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS - 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(sentEvents()).toEqual(["throttled", "throttled"]);
	});

	it("sends by fetch even when a beacon exists, so a server error is retried", async () => {
		// A beacon says only "queued": it would hide the 500 below
		const beacon = vi.fn().mockReturnValue(true);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("kept");
		await vi.advanceTimersByTimeAsync(FLUSH_MS + FIRST_BACKOFF_MS);
		expect(beacon).not.toHaveBeenCalled();
		expect(mockFetch.mock.calls[0][0]).toBe("/api/analytics/events");
		expect(sentEvents()).toEqual(["kept", "kept"]);
	});

	it("gives up on a request that never answers and retries it", async () => {
		// The first request hangs until it is aborted
		mockFetch.mockImplementationOnce(
			(_url: string, init: RequestInit) =>
				new Promise<Response>((_resolve, reject) => {
					init.signal?.addEventListener("abort", () =>
						reject(new DOMException("aborted", "AbortError")),
					);
				}),
		);
		mockFetch.mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("stalled");
		await vi.advanceTimersByTimeAsync(FLUSH_MS + SEND_TIMEOUT_MS - 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1 + FIRST_BACKOFF_MS);
		expect(sentEvents()).toEqual(["stalled", "stalled"]);
	});
});

describe("analytics queue after a failed batch", () => {
	/** ~4 KB events: 15 of them split into three size-limited batches A, B, C. */
	const FILLER = "x".repeat(BE.maxUrl);
	const NAMES = Array.from({ length: 15 }, (_, i) => `e${i}`);

	async function queueThreeBatches(): Promise<void> {
		const { track } = await loadQueue();
		for (const name of NAMES) track(name, { page: FILLER, ref: FILLER });
	}

	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("splits the test queue into three batches (precondition)", async () => {
		mockFetch.mockResolvedValue(ok());
		await queueThreeBatches();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(sentBatchEvents()).toHaveLength(3);
	});

	it("keeps the batches after a failed one (B fails → B and C resent, A not)", async () => {
		mockFetch
			.mockResolvedValueOnce(ok())
			.mockResolvedValueOnce(serverError())
			.mockResolvedValue(ok());
		await queueThreeBatches();
		await vi.advanceTimersByTimeAsync(FLUSH_MS + MAX_BACKOFF_MS);

		const [a, b, ...retries] = sentBatchEvents();
		const retried = retries.flat();
		// B and C come back in order; A is not resent
		expect(retried).toEqual(NAMES.slice(a.length));
		expect(retried.slice(0, b.length)).toEqual(b);
	});

	it("resends every batch when the first one fails", async () => {
		mockFetch
			.mockRejectedValueOnce(new TypeError("offline"))
			.mockResolvedValue(ok());
		await queueThreeBatches();
		await vi.advanceTimersByTimeAsync(FLUSH_MS + MAX_BACKOFF_MS);
		const [, ...retries] = sentBatchEvents();
		expect(retries.flat()).toEqual(NAMES);
	});

	it("drops a rejected batch (400) and still sends the batches after it", async () => {
		mockFetch
			.mockResolvedValueOnce(ok())
			.mockResolvedValueOnce(new Response(null, { status: 400 }))
			.mockResolvedValue(ok());
		await queueThreeBatches();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		const batches = sentBatchEvents();
		// One flush sent every batch once, the rejected one included…
		expect(batches.flat()).toEqual(NAMES);
		// …and nothing is retried later
		await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS);
		expect(sentBatchEvents()).toEqual(batches);
	});

	it("runs one request at a time and sends each event once, in order", async () => {
		const slow = deferredResponse();
		mockFetch.mockReturnValueOnce(slow.promise).mockResolvedValue(ok());
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);

		// While the first request hangs: a full batch, then the page is hidden and closed
		const names = Array.from({ length: BATCH_MAX }, (_, i) => `e${i}`);
		for (const name of names) track(name);
		window.dispatchEvent(new Event("pagehide"));
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);

		slow.resolve(ok());
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["pageLoad", ...names]);
	});
});

/** jsdom's Blob cannot be read back synchronously; this one keeps the text it was given. */
class TextBlob {
	readonly text: string;
	readonly size: number;
	constructor(parts: string[]) {
		this.text = parts.join("");
		this.size = new TextEncoder().encode(this.text).length;
	}
}

describe("analytics when the page is hidden", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		Reflect.deleteProperty(window, "__analytics");
		Reflect.deleteProperty(window, "pbjs");
	});

	/** Loads the module, starts it and queues ~4 KB events (several beacon batches). */
	async function startWithEvents(count: number): Promise<{
		track: (name: string, payload?: Record<string, unknown>) => void;
		names: string[];
	}> {
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		const filler = "x".repeat(BE.maxUrl);
		const names = Array.from({ length: count }, (_, i) => `e${i}`);
		for (const name of names) track(name, { page: filler, ref: filler });
		return { track, names };
	}

	/** Events of the beacon calls the browser accepted. */
	function beaconEvents(beacon: ReturnType<typeof vi.fn>): string[] {
		return beacon.mock.calls
			.filter((_, i) => beacon.mock.results[i]?.value === true)
			.flatMap(([, blob]) =>
				(JSON.parse((blob as TextBlob).text) as SentEvent[]).map((e) =>
					String(e.event),
				),
			);
	}

	function stubBeacon(beacon: ReturnType<typeof vi.fn>): void {
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
		vi.stubGlobal("Blob", TextBlob);
	}

	it("hands the queue to the beacon at once, even while a request is in flight", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		const slow = deferredResponse();
		mockFetch.mockReturnValueOnce(slow.promise);
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);

		track("late");
		window.dispatchEvent(new Event("pagehide"));
		// No timer has to run: the beacon took the event synchronously
		expect(beaconEvents(beacon)).toEqual(["late"]);
	});

	it("sends everything by beacon when it accepts every batch", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		const { names } = await startWithEvents(30);
		window.dispatchEvent(new Event("pagehide"));
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(beacon.mock.calls.length).toBeGreaterThan(1);
		expect(beaconEvents(beacon)).toEqual(["pageLoad", ...names]);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("sends what the beacon refused by fetch, in order, never twice", async () => {
		// The first batch is taken, the rest refused
		const beacon = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
		stubBeacon(beacon);
		mockFetch.mockResolvedValue(ok());
		const { names } = await startWithEvents(30);
		window.dispatchEvent(new Event("pagehide"));
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		const byBeacon = beaconEvents(beacon);
		const byFetch = sentEvents();
		expect(byBeacon.length).toBeGreaterThan(0);
		expect(byFetch.length).toBeGreaterThan(0);
		expect([...byBeacon, ...byFetch]).toEqual(["pageLoad", ...names]);
	});

	it("keeps the queue for the retry while the backend is failing", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		track("during");
		setVisibility("hidden");
		expect(beacon).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS);
		expect(sentEvents()).toEqual(["pageLoad", "pageLoad", "during"]);
	});

	it("still tries the beacon when the page closes during a backoff (last chance)", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		track("during");
		window.dispatchEvent(new Event("pagehide"));
		expect(beaconEvents(beacon)).toEqual(["pageLoad", "during"]);
		// Nothing is left to retry, so nothing is sent twice
		await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS);
		expect(sentEvents()).toEqual(["pageLoad"]);
	});

	it("on close during a backoff, sends what the beacon refused once, by the retry", async () => {
		// The beacon takes the first batch and refuses the rest
		const beacon = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
		stubBeacon(beacon);
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { names } = await startWithEvents(15);
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		// The first batch failed; everything waits for the backoff
		const failed = sentEvents();
		window.dispatchEvent(new Event("pagehide"));
		const byBeacon = beaconEvents(beacon);
		expect(byBeacon.length).toBeGreaterThan(0);
		// The rest is not sent at once: it waits for the backoff
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS - 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS * 2);
		const retried = sentEvents().slice(failed.length);
		expect([...byBeacon, ...retried]).toEqual(["pageLoad", ...names]);
	});

	it("after the beacon took everything during a backoff, the next event waits only the normal delay", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		window.dispatchEvent(new Event("pagehide"));
		expect(beaconEvents(beacon)).toEqual(["pageLoad"]);
		// The page came back (bfcache): a new event goes out after the normal delay
		track("back");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(sentEvents().at(-1)).toBe("back");
	});

	it("reaches the batches behind one in flight (they stay in the queue)", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		const slow = deferredResponse();
		mockFetch.mockReturnValueOnce(slow.promise);
		const { names } = await startWithEvents(15);
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		// Batch A is in flight; B and C wait behind it
		expect(mockFetch).toHaveBeenCalledTimes(1);
		const inFlight = sentEvents();
		window.dispatchEvent(new Event("pagehide"));
		expect([...inFlight, ...beaconEvents(beacon)]).toEqual([
			"pageLoad",
			...names,
		]);
	});

	it("hands the queue over when the tab is hidden, not when it is shown", async () => {
		const beacon = vi.fn().mockReturnValue(true);
		stubBeacon(beacon);
		const { initAnalytics, track } = await loadQueue();
		initAnalytics();
		setVisibility("visible");
		expect(beacon).not.toHaveBeenCalled();
		track("hidden");
		setVisibility("hidden");
		expect(beaconEvents(beacon)).toEqual(["pageLoad", "hidden"]);
	});
});

describe("analytics backoff", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("backs off 2, 4, 8, then 10 s, and returns to the normal delay after a success", async () => {
		mockFetch
			.mockResolvedValueOnce(serverError())
			.mockResolvedValueOnce(serverError())
			.mockResolvedValueOnce(serverError())
			.mockResolvedValueOnce(serverError())
			.mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("x");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		for (const [i, gap] of BACKOFF_STEPS_MS.entries()) {
			await vi.advanceTimersByTimeAsync(gap - 1);
			expect(mockFetch).toHaveBeenCalledTimes(i + 1);
			await vi.advanceTimersByTimeAsync(1);
			expect(mockFetch).toHaveBeenCalledTimes(i + 2);
		}
		// The fifth request succeeded: the next event waits only the normal delay
		track("y");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(sentEvents().at(-1)).toBe("y");
	});

	it("a full batch during the backoff waits for the retry", async () => {
		mockFetch.mockResolvedValueOnce(serverError()).mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("first");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);

		for (let i = 0; i < BATCH_MAX; i++) track(`e${i}`);
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS - 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		// The retry sends all 51 events: one full batch of 50, then 1
		expect(sentEvents()).toEqual([
			"first",
			"first",
			...Array.from({ length: BATCH_MAX }, (_, i) => `e${i}`),
		]);
	});

	it("waits the full backoff even when a flush timer was set during the failed request", async () => {
		const slow = deferredResponse();
		mockFetch.mockReturnValueOnce(slow.promise).mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("a");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		// While "a" is in flight, "b" sets the normal 1.5 s flush timer
		track("b");
		await vi.advanceTimersByTimeAsync(FLUSH_MS / 2);
		slow.resolve(serverError());
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS - 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(sentEvents()).toEqual(["a", "a", "b"]);
	});
});

describe("analytics queue cap", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	async function emitWhileDown(count: number): Promise<string[]> {
		mockFetch.mockImplementation(async () => serverError());
		const { track } = await loadQueue();
		const names = Array.from({ length: count }, (_, i) => `e${i + 1}`);
		for (const name of names) track(name);
		// A few failed retries while the backend is down
		await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS * 3);
		mockFetch.mockReset();
		mockFetch.mockResolvedValue(ok());
		await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS * 2);
		return names;
	}

	it("keeps only the newest events while the backend is down, in order", async () => {
		const names = await emitWhileDown(MAX_QUEUED_EVENTS + 10);
		expect(sentEvents()).toEqual(names.slice(10));
	});

	it("keeps exactly the cap (boundary: cap kept, cap + 1 drops the oldest)", async () => {
		const atCap = await emitWhileDown(MAX_QUEUED_EVENTS);
		expect(sentEvents()).toEqual(atCap);

		vi.unstubAllGlobals();
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
		mockFetch.mockReset();
		const overCap = await emitWhileDown(MAX_QUEUED_EVENTS + 1);
		expect(sentEvents()).toEqual(overCap.slice(1));
	});

	it("keeps no timer once the queue is empty, and sends nothing more", async () => {
		mockFetch.mockResolvedValue(ok());
		const { track } = await loadQueue();
		track("only");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["only"]);
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});
});

describe("analytics page helpers", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset().mockResolvedValue(ok());
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		Reflect.deleteProperty(window, "__analytics");
		// The module creates `window.pbjs` itself when Prebid is absent; unstubAllGlobals keeps it
		Reflect.deleteProperty(window, "pbjs");
	});

	it("exposes adModuleLoad and bidWon; bidWon sends one win with the bid fields", async () => {
		stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		const helpers = (
			window as unknown as { __analytics: Record<string, (b: object) => void> }
		).__analytics;
		expect(Object.keys(helpers)).toEqual(["adModuleLoad", "bidWon"]);
		helpers.bidWon({
			bidder: "adtell",
			cpm: 1.5,
			cur: "USD",
			adUnitCode: "ad-top",
		});
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);

		const sent = sentRecords();
		expect(sent.map((e) => e.event)).toEqual(["pageLoad", "bidWon"]);
		expect(sent[1]).toMatchObject({
			bidder: "adtell",
			cpm: 1.5,
			cur: "USD",
			adUnitCode: "ad-top",
		});
		expect(sent.every(fitsBackendSchema)).toBe(true);
	});

	it("adModuleLoad sends one event with the page and visitor fields, and no adapter", async () => {
		stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		(
			window as unknown as { __analytics: { adModuleLoad: () => void } }
		).__analytics.adModuleLoad();
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);

		const sent = sentRecords();
		expect(sent.map((e) => e.event)).toEqual(["pageLoad", "adModuleLoad"]);
		expect(Object.keys(sent[1]).sort()).toEqual(Object.keys(sent[0]).sort());
		expect(sent[1]).not.toHaveProperty("adapter");
		expect(sent.every(fitsBackendSchema)).toBe(true);
	});

	it("starts once: a second call adds no pageLoad or subscriptions", async () => {
		const onEvent = vi.fn();
		vi.stubGlobal("pbjs", {
			onEvent,
			que: { push: (fn: () => void) => fn() },
		});
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		initAnalytics();
		expect(onEvent).toHaveBeenCalledTimes(RELAYED_EVENTS);
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["pageLoad"]);
	});

	it("relays the Prebid events it subscribes to", async () => {
		const handlers = stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		expect(handlers.size).toBe(RELAYED_EVENTS);
		handlers.get("auctionEnd")?.({ auctionId: "a1", timestamp: 1 });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["pageLoad", "auctionEnd"]);
	});

	it("does not poll when Prebid never loads", async () => {
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["pageLoad"]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("subscribes when Prebid loads later and runs its queue", async () => {
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		const pb = (
			window as unknown as {
				pbjs: { que: Array<() => void>; onEvent?: unknown };
			}
		).pbjs;
		expect(pb.que).toHaveLength(1);

		// Prebid fills the same global object, then drains the queue
		const handlers = new Map<string, unknown>();
		pb.onEvent = (name: string, fn: unknown) => handlers.set(name, fn);
		for (const fn of pb.que) fn();
		expect(handlers.size).toBe(RELAYED_EVENTS);
	});

	it("prints nothing to the console", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(log).not.toHaveBeenCalled();
		expect(warn).not.toHaveBeenCalled();
	});
});

describe("analytics events on the wire", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch.mockReset().mockResolvedValue(ok());
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		Reflect.deleteProperty(window, "__analytics");
		Reflect.deleteProperty(window, "pbjs");
	});

	it("sends only the fields the backend keeps", async () => {
		const handlers = stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		handlers.get("bidResponse")?.({
			bidder: "adtell",
			adUnitCode: "ad-top",
			cpm: 1.2,
			currency: "EUR",
			creativeId: 7,
			adomain: ["shop.example"],
			ad: "<div>creative html</div>",
			adUnits: [{ code: "ad-top" }],
			bidderRequests: [{ bidderCode: "adtell" }],
			auctionId: "a1",
		});
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);

		const bid = sentRecords().find((e) => e.event === "bidResponse");
		expect(bid).toMatchObject({
			bidder: "adtell",
			adUnitCode: "ad-top",
			cpm: 1.2,
			cur: "EUR",
			creativeId: 7,
			adomain: ["shop.example"],
			adapter: "prebid",
		});
		expect(bid).not.toHaveProperty("ad");
		expect(sentRecords().every(fitsBackendSchema)).toBe(true);
	});

	it("bounds bad fields so the rest of the batch is accepted", async () => {
		const { track } = await loadQueue();
		track("bidWon", {
			page: `https://site.example/${"a".repeat(3_000)}`,
			cpm: 5_000,
			adomain: "x.com",
			creativeId: { nested: true },
		});
		track("bad name with spaces");
		track("afterBad", { cpm: Number.NaN });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);

		const sent = sentRecords();
		expect(sent.map((e) => e.event)).toEqual(["bidWon", "afterBad"]);
		expect(sent.every(fitsBackendSchema)).toBe(true);
		expect(String(sent[0].page)).toHaveLength(BE.maxUrl);
		expect(sent[0]).not.toHaveProperty("cpm");
		expect(sent[0]).not.toHaveProperty("adomain");
		expect(sent[0]).not.toHaveProperty("creativeId");
		expect(sent[1]).not.toHaveProperty("cpm");
	});

	it("cuts long URLs by characters, keeping Cyrillic and emoji whole", async () => {
		const { track } = await loadQueue();
		const page = `${"п".repeat(BE.maxUrl - 1)}😀tail`;
		track("pageLoad", { page, ref: "Новини 📰" });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		const [sent] = sentRecords();
		expect([...String(sent.page)]).toHaveLength(BE.maxUrl);
		expect(String(sent.page).endsWith("😀")).toBe(true);
		expect(sent.ref).toBe("Новини 📰");
	});

	it("keeps the page fields when a Prebid payload carries wrong types for them", async () => {
		const handlers = stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		handlers.get("bidResponse")?.({
			bidder: "adtell",
			uid: 42,
			page: { href: "x" },
			adapter: ["not", "a", "string"],
			cpm: 2,
			currency: "eur",
		});
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		const bid = sentRecords().find((e) => e.event === "bidResponse");
		expect(bid?.uid).toEqual(expect.any(String));
		expect(bid?.page).toBe(location.href);
		expect(bid?.adapter).toBe("prebid");
		// A currency the backend would reject is left out, not relabelled as USD
		expect(bid).not.toHaveProperty("cur");
		expect(bid?.cpm).toBe(2);
		expect(sentRecords().every(fitsBackendSchema)).toBe(true);
	});

	it.each([
		["broken JSON", "{not json"],
		["the wrong shape", JSON.stringify({ id: 42 })],
		["null", "null"],
	])(
		"starts a new session when the stored session id is %s",
		async (_, stored) => {
			sessionStorage.setItem("sid", stored);
			const { track } = await loadQueue();
			track("one");
			track("two");
			await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
			const [one, two] = sentRecords();
			expect(one.sid).toEqual(expect.any(String));
			expect(two.sid).toBe(one.sid);
		},
	);

	it("sends an array payload (bidTimeout) without numeric keys", async () => {
		const handlers = stubPrebid();
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		handlers.get("bidTimeout")?.([{ bidder: "slow" }, { bidder: "slower" }]);
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		const timeout = sentRecords().find((e) => e.event === "bidTimeout");
		expect(timeout).toBeDefined();
		expect(timeout).not.toHaveProperty("0");
		expect(sentRecords().every(fitsBackendSchema)).toBe(true);
	});
});
