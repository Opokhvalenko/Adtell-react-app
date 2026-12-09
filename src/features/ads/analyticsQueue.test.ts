import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Longer than the module's flush delay and its first backoff step. */
const FLUSH_WAIT_MS = 2_500;

/** The module's flush delay and its first backoff step after a failed send. */
const FLUSH_MS = 1_500;
const FIRST_BACKOFF_MS = 2_000;
/** Big enough that two events fit under the module's 60 KB payload limit and three do not. */
const BIG_EVENT_CHARS = 25_000;

const mockFetch = vi.fn();

function sentEvents(): string[] {
	return mockFetch.mock.calls.flatMap(([, init]) =>
		(JSON.parse(String(init.body)) as Array<{ event: string }>).map(
			(e) => e.event,
		),
	);
}

/** The events of each request, in order. */
function sentBatchEvents(): string[][] {
	return mockFetch.mock.calls.map(([, init]) =>
		(JSON.parse(String(init.body)) as Array<{ event: string }>).map(
			(e) => e.event,
		),
	);
}

/** A fresh module per test: the queue lives in module state. */
async function loadQueue() {
	vi.resetModules();
	return import("../../../modules/analytics.module.js");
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
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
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
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		track("next");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS * 4);
		expect(sentEvents()).toEqual(["rejected", "next"]);
	});

	it("retries a batch after a server error", async () => {
		mockFetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		const { track } = await loadQueue();
		track("retried");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS * 4);
		expect(sentEvents()).toEqual(["retried", "retried"]);
	});
	it("splits a large queue into batches under the payload limit", async () => {
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		const { track } = await loadQueue();
		// Three events of ~25 KB: two fit under the 60 KB limit, the third goes alone
		for (const n of [1, 2, 3])
			track(`big-${n}`, { blob: "x".repeat(BIG_EVENT_CHARS) });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentBatchEvents()).toEqual([["big-1", "big-2"], ["big-3"]]);
	});

	it("retries a throttled batch (429) only after the backoff", async () => {
		mockFetch.mockResolvedValueOnce(new Response(null, { status: 429 }));
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		const { track } = await loadQueue();
		track("throttled");
		await vi.advanceTimersByTimeAsync(FLUSH_MS);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_MS - 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(sentEvents()).toEqual(["throttled", "throttled"]);
	});

	it("uses sendBeacon when the browser accepts it, and fetch when it refuses", async () => {
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		const beacon = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
		const { track } = await loadQueue();

		track("by-beacon");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(beacon).toHaveBeenCalledTimes(1);
		expect(beacon.mock.calls[0][0]).toBe("/api/analytics/events");
		expect(mockFetch).not.toHaveBeenCalled();

		track("by-fetch");
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["by-fetch"]);
	});
});

describe("analytics page helpers", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockFetch
			.mockReset()
			.mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal("fetch", mockFetch);
		vi.stubGlobal("navigator", { ...navigator, sendBeacon: undefined });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		Reflect.deleteProperty(window, "__analytics");
	});

	it("bidWon sends one win with the bid fields", async () => {
		// Prebid present: the module subscribes once instead of polling for it
		vi.stubGlobal("pbjs", {
			onEvent: vi.fn(),
			que: { push: (fn: () => void) => fn() },
		});
		const { initAnalytics } = await loadQueue();
		initAnalytics({ context: { site: "e2e" } });
		const helpers = (
			window as unknown as { __analytics: { bidWon: (b: object) => void } }
		).__analytics;
		helpers.bidWon({ bidder: "adtell", cpm: 1.5 });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);

		const sent = mockFetch.mock.calls.flatMap(
			([, init]) =>
				JSON.parse(String(init.body)) as Array<Record<string, unknown>>,
		);
		expect(sent.map((e) => e.event)).toEqual(["pageLoad", "bidWon"]);
		expect(sent[1]).toMatchObject({
			wins: 1,
			bidder: "adtell",
			cpm: 1.5,
			cur: "USD",
			site: "e2e",
		});
	});

	it("relays the Prebid events it subscribes to", async () => {
		const handlers = new Map<string, (data: unknown) => void>();
		vi.stubGlobal("pbjs", {
			onEvent: (name: string, fn: (data: unknown) => void) =>
				handlers.set(name, fn),
			que: { push: (fn: () => void) => fn() },
		});
		const { initAnalytics } = await loadQueue();
		initAnalytics();
		expect([...handlers.keys()]).toEqual(
			expect.arrayContaining(["auctionInit", "auctionEnd", "bidWon", "noBid"]),
		);
		handlers.get("auctionEnd")?.({ auctionId: "a1", timestamp: 1 });
		await vi.advanceTimersByTimeAsync(FLUSH_WAIT_MS);
		expect(sentEvents()).toEqual(["pageLoad", "auctionEnd"]);
	});
});
