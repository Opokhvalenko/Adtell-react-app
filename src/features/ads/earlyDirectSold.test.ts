import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	EARLY_ANSWER_MAX_AGE_MS,
	SIDE_SIZES,
	topBannerSizes,
} from "../../../modules/prebid.auction.js";
import {
	answerAuction,
	answerWithBids,
	type DelayedAnswer,
	delayedFetch,
	FAST_ANSWER_MS,
	type FakePbjs,
	fakePbjs,
	loadModule,
	mountSlot,
	ownLineItem,
	SHORT_MS,
} from "./adsTestUtils";

const TOP = "ad-top-adtelligent";
const SIDE = "ad-right-bidmatic";
/** A phone: the top banner gets its narrowest tier. */
const PHONE_WIDTH = 375;

const prebidScripts = () =>
	[...document.querySelectorAll("script")].filter((s) =>
		/\/prebid\/prebid\.js$/.test(s.src),
	);

/** The `size` of every `/api/bid` request so far, in order. */
function askedSizes(fetch: ReturnType<typeof vi.fn>): string[] {
	return fetch.mock.calls
		.map(([url]) => String(url))
		.filter((url) => url.startsWith("/api/bid"))
		.map((url) => new URL(url, location.origin).searchParams.get("size") ?? "");
}

const sizeOf = ([w, h]: number[]) => `${w}x${h}`;
const topSize = () => sizeOf(topBannerSizes(window.innerWidth)[0]);
const sideSize = sizeOf(SIDE_SIZES[0]);

const frameIn = (id: string) =>
	document.getElementById(id)?.querySelector("iframe") ?? null;

/** `/api/bid` answers every request the same way, on the fake clock. */
function ownAdServer(answer: DelayedAnswer) {
	const fetch = delayedFetch(answer);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

/** `/api/bid` answers its first request with `first` and every later one with `rest`. */
function ownAdServerInTurn(first: DelayedAnswer, rest: DelayedAnswer) {
	const firstFetch = delayedFetch(first);
	const restFetch = delayedFetch(rest);
	let bidRequests = 0;
	const fetch = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
		const isBid = String(url).startsWith("/api/bid");
		if (isBid) bidRequests += 1;
		return (isBid && bidRequests === 1 ? firstFetch : restFetch)(url, init);
	});
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

const noLineItem: DelayedAnswer = { status: 204, headersMs: FAST_ANSWER_MS };

const lineItemSoon: DelayedAnswer = {
	status: 200,
	body: ownLineItem(),
	headersMs: FAST_ANSWER_MS,
};

/** Lets `initAds` run up to the Prebid download it waits for. */
async function untilPrebidLoads(): Promise<HTMLScriptElement> {
	await vi.advanceTimersByTimeAsync(0);
	const [script] = prebidScripts();
	expect(script).toBeDefined();
	return script;
}

/** Prebid's file arrives; the auction then reaches `requestBids`. */
async function prebidArrives(script: HTMLScriptElement): Promise<void> {
	script.dispatchEvent(new Event("load"));
	await vi.advanceTimersByTimeAsync(SHORT_MS);
}

describe("the first auction asks the own ad server while Prebid still loads (AFE-R76)", () => {
	let pbjs: FakePbjs;
	const width = window.innerWidth;

	beforeEach(() => {
		vi.useFakeTimers();
		// Not loaded yet: the module adds the Prebid script and waits for it
		pbjs = fakePbjs(false);
		Object.assign(pbjs, { getBidResponsesForAdUnitCode: () => ({ bids: [] }) });
		Object.assign(window, { pbjs, __adslog: [] });
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		Object.defineProperty(window, "innerWidth", {
			value: width,
			configurable: true,
		});
		document.body.replaceChildren();
		document.head.replaceChildren();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
		Reflect.deleteProperty(window, "__adslog");
	});

	it("asks for each slot before Prebid is ready, and the auction uses that answer", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const done = initAds();

		const script = await untilPrebidLoads();
		expect(askedSizes(fetch)).toEqual([topSize()]);

		await prebidArrives(script);
		await done;
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch)).toEqual([topSize()]);
		expect(frameIn(TOP)).not.toBeNull();
	});

	it("each try asks once: after a failed Prebid load, the retry asks again and uses its own answer", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds } = await loadModule();

		const failed = initAds().then(
			() => "ok",
			() => "failed",
		);
		const first = await untilPrebidLoads();
		first.dispatchEvent(new Event("error"));
		expect(await failed).toBe("failed");
		expect(askedSizes(fetch)).toHaveLength(1);

		const retry = initAds();
		const second = await untilPrebidLoads();
		expect(askedSizes(fetch)).toHaveLength(2);
		await prebidArrives(second);
		await retry;
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch)).toHaveLength(2);
		expect(frameIn(TOP)).not.toBeNull();
	});

	it("a slot that mounts while Prebid loads gets its own request and its line item", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const done = initAds();
		const script = await untilPrebidLoads();

		mountSlot(SIDE);
		await prebidArrives(script);
		await done;
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch).sort()).toEqual([sideSize, topSize()].sort());
		expect(frameIn(TOP)).not.toBeNull();
		expect(frameIn(SIDE)).not.toBeNull();
	});

	it("a top banner whose size changed while Prebid loaded is asked again in the new size, and the old answer is not used", async () => {
		// Old size: a line item; new size: none, so a stale answer would still render one
		const fetch = ownAdServerInTurn(lineItemSoon, noLineItem);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const done = initAds();
		const script = await untilPrebidLoads();
		const before = topSize();

		Object.defineProperty(window, "innerWidth", {
			value: PHONE_WIDTH,
			configurable: true,
		});
		expect(topSize()).not.toBe(before);
		await prebidArrives(script);
		await done;
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch)).toEqual([before, topSize()]);
		expect(frameIn(TOP)).toBeNull();
	});

	it("an early answer that waited too long for Prebid is asked again, and the new answer is used", async () => {
		const fetch = ownAdServerInTurn(lineItemSoon, noLineItem);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const done = initAds();
		const script = await untilPrebidLoads();

		await vi.advanceTimersByTimeAsync(EARLY_ANSWER_MAX_AGE_MS + SHORT_MS);
		await prebidArrives(script);
		await done;
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch)).toEqual([topSize(), topSize()]);
		expect(frameIn(TOP)).toBeNull();
	});

	it("two boots at once (main.tsx and a slot change) ask once per slot", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const one = initAds();
		const two = initAds();
		const script = await untilPrebidLoads();
		await prebidArrives(script);
		await Promise.all([one, two]);
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch)).toEqual([topSize()]);
	});

	it("once Prebid is ready, a later boot asks only in its own auction, not while one still runs", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const first = initAds();
		const script = await untilPrebidLoads();
		await prebidArrives(script);
		await first;
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);

		// The first auction is not answered yet: a new slot's boot waits for it
		mountSlot(SIDE);
		void initAds();
		await vi.advanceTimersByTimeAsync(SHORT_MS);

		expect(askedSizes(fetch)).toEqual([topSize()]);
	});

	it("nothing to fill (the slot already shows an ad): no request", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP).append(document.createElement("div"));
		const { initAds } = await loadModule();
		const done = initAds();
		const script = await untilPrebidLoads();
		await prebidArrives(script);
		await done;

		expect(askedSizes(fetch)).toEqual([]);
		expect(pbjs.requestBids).not.toHaveBeenCalled();
	});

	it("an early 503 gives no line item, and the auction goes on with a bidder's ad", async () => {
		const fetch = ownAdServer({ status: 503, headersMs: FAST_ANSWER_MS });
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const done = initAds();
		const script = await untilPrebidLoads();
		await prebidArrives(script);
		await done;
		await answerAuction(pbjs, 0);

		expect(askedSizes(fetch)).toEqual([topSize()]);
		expect(frameIn(TOP)).not.toBeNull();
	});

	it("a Refresh asks the own ad server again instead of reusing the first answer", async () => {
		const fetch = ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		const done = initAds();
		const script = await untilPrebidLoads();
		await prebidArrives(script);
		await done;
		await answerAuction(pbjs, 0);

		const refreshed = refreshAds([TOP]);
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await refreshed;

		expect(askedSizes(fetch)).toEqual([topSize(), topSize()]);
	});
});
