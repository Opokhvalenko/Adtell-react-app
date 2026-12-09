import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	answerAuction,
	answerWithBids,
	type FakePbjs,
	fakePbjs,
	loadModule,
	mountSlot,
	SHORT_MS,
	settle,
} from "./adsTestUtils";

const TOP = "ad-top-adtelligent";
const SIDE = "ad-right-bidmatic";

/** The config object of the first `setConfig` call. */
function firstConfig(pbjs: FakePbjs): { ortb2?: { site?: object } } {
	const [args] = pbjs.setConfig.mock.calls as unknown as Array<
		[{ ortb2?: { site?: object } }]
	>;
	return args[0];
}

/** Starts a call and lets it reach `requestBids` (or the queue). */
async function start(call: Promise<unknown>): Promise<void> {
	await vi.advanceTimersByTimeAsync(SHORT_MS);
	await call;
}

describe("which slots an auction fills", () => {
	let pbjs: FakePbjs;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		answerWithBids(pbjs);
		Object.assign(window, { pbjs });
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("[]", { status: 200 })),
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		history.replaceState({}, "", "/");
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
	});

	it("Refresh right after an auction runs a new one instead of being skipped", async () => {
		mountSlot(SIDE);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		await vi.advanceTimersByTimeAsync(100);
		await start(refreshAds());

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("a slot that mounts next to filled ones gets an auction of its own: filled slots keep their ad", async () => {
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		expect(
			document.getElementById(TOP)?.querySelector("iframe"),
		).not.toBeNull();

		// The sidebar appears after a resize
		mountSlot(SIDE);
		await start(initAds());

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		expect(pbjs.requestBids.mock.calls[1][0].adUnitCodes).toEqual([SIDE]);
	});

	it("with every slot filled, a slot change runs no auction", async () => {
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		await settle(initAds());

		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
	});

	it("a slot whose ad was wiped (same element) is filled again", async () => {
		const el = mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		// AdSlot's cleanup empties the element when its sizes change
		el.replaceChildren();
		await start(initAds());

		expect(pbjs.requestBids.mock.calls[1][0].adUnitCodes).toEqual([TOP]);
	});

	it("a slot whose auction failed before the bid request is tried again", async () => {
		mountSlot(TOP);
		pbjs.requestBids.mockImplementationOnce(() => {
			throw new Error("bidder crashed");
		});
		const { initAds } = await loadModule();
		const failed = initAds().then(
			() => "ok",
			() => "failed",
		);
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(await failed).toBe("failed");

		await start(initAds());

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		expect(pbjs.requestBids.mock.calls[1][0].adUnitCodes).toEqual([TOP]);
	});

	it("a slot change during an auction re-runs only for slots without an ad", async () => {
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());

		// A new slot mounts while the first auction runs: the call waits
		mountSlot(SIDE);
		await start(initAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);

		await answerAuction(pbjs, 0);

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		expect(pbjs.requestBids.mock.calls[1][0].adUnitCodes).toEqual([SIDE]);
	});

	it("Refresh clicked during an auction re-runs every slot", async () => {
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());

		mountSlot(SIDE);
		await start(initAds());
		await start(refreshAds());
		await answerAuction(pbjs, 0);

		expect(pbjs.requestBids.mock.calls[1][0].adUnitCodes).toEqual([TOP, SIDE]);
	});

	it("two Refresh clicks during an auction give exactly one more auction", async () => {
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());

		await start(refreshAds());
		await start(refreshAds());
		await answerAuction(pbjs, 0);
		await answerAuction(pbjs, 1);

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});
});

describe("page targeting per auction", () => {
	let pbjs: FakePbjs;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		answerWithBids(pbjs);
		Object.assign(window, { pbjs });
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("[]", { status: 200 })),
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		history.replaceState({}, "", "/");
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
	});

	it("an auction is tagged with the page it runs on, not the page the setup ran on", async () => {
		// A hard load of Ad Demo, then the reader goes home
		history.replaceState({}, "", "/ads/demo");
		mountSlot(SIDE);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		expect(
			pbjs.requestBids.mock.calls[0][0].ortb2?.site?.ext?.data?.section,
		).toBe("ads_demo");

		history.replaceState({}, "", "/");
		await start(refreshAds());

		const site = pbjs.requestBids.mock.calls[1][0].ortb2?.site;
		expect(site?.ext?.data?.section).toBe("home");
		expect(site?.page).toBe(location.href);
		// The one-time config keeps only what does not change between pages
		expect(firstConfig(pbjs).ortb2?.site).toEqual({
			domain: location.hostname,
		});
	});

	it("currentSection: a short ad-server value from any path", async () => {
		const { currentSection } = await loadModule();

		expect(currentSection("/")).toBe("home");
		expect(currentSection("")).toBe("home");
		expect(currentSection("/ads/demo")).toBe("ads_demo");
		expect(currentSection("/ads/demo/")).toBe("ads_demo");
		expect(currentSection("/Article/ABC-123")).toBe("article_abc_123");
		// pathname is percent-encoded; non-Latin letters are dropped
		expect(currentSection("/%D1%81%D1%82%D0%B0%D1%82%D1%82%D1%96/1")).toBe("1");
		expect(currentSection("/%D1%81%D1%82")).toBe("home");
		// A broken escape does not throw
		expect(currentSection("/a%E0%A4%A")).toBe("a_e0_a4_a");
		expect(currentSection(`/article/${"x".repeat(80)}`)).toHaveLength(40);
	});
});

describe("a Prebid that never runs its queue", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
	});

	it("fails after the queue timeout, and the next call sets up once and runs", async () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("[]", { status: 200 })),
		);
		const pbjs = fakePbjs();
		const stuck: Array<() => void> = [];
		let awake = false;
		pbjs.que = { push: (fn) => (awake ? fn() : void stuck.push(fn)) };
		Object.assign(window, { pbjs });
		mountSlot(TOP);
		const { initAds, PREBID_QUEUE_TIMEOUT_MS } = await loadModule();

		let outcome: unknown = "pending";
		initAds().then(
			() => {
				outcome = "ok";
			},
			(err: unknown) => {
				outcome = err;
			},
		);
		await vi.advanceTimersByTimeAsync(PREBID_QUEUE_TIMEOUT_MS - 1);
		expect(outcome).toBe("pending");
		await vi.advanceTimersByTimeAsync(1);
		expect(outcome).toBeInstanceOf(Error);
		expect((outcome as Error).message).toBe("Prebid queue did not run");

		// Prebid wakes up late and runs what was queued, then the next call retries
		awake = true;
		for (const fn of stuck.splice(0)) fn();
		await settle(initAds());

		expect(pbjs.setConfig).toHaveBeenCalledTimes(1);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
	});
});

describe("a Prebid that runs its queue", () => {
	afterEach(() => {
		vi.useRealTimers();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
	});

	it("leaves no timeout timer behind", async () => {
		vi.useFakeTimers();
		Object.assign(window, { pbjs: fakePbjs() });
		const { ensurePrebid } = await loadModule();

		await ensurePrebid();

		expect(vi.getTimerCount()).toBe(0);
	});
});
