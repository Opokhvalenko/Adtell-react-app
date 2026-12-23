import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { creativeIn, playAdFrames } from "@/test/adFrame";
import {
	AD_FRAME_RENDER_TIMEOUT_MS,
	EMPTY_SLOT_TEXT,
	LATE_PASS_MS,
} from "../../../modules/prebid.auction.js";
import {
	answerAuction,
	answerWithBids,
	bidFor,
	type DelayedAnswer,
	delayedFetch,
	FAST_ANSWER_MS,
	type FakePbjs,
	fakePbjs,
	lastAuctionId,
	loadAdFrames,
	loadModule,
	mountSlot,
	ownLineItem,
	SHORT_MS,
	SLOW_ANSWER_MS,
	WATCHDOG_MS,
} from "./adsTestUtils";

const TOP = "ad-top-adtelligent";
const SIDE = "ad-right-bidmatic";

type Logged = { type: string; payload: Record<string, unknown> };

/** Every `ads:prebid` entry the module logs (what Ad Demo's table reads), until `stop()`. */
function recordLog(): { log: Logged[]; stop: () => void } {
	const log: Logged[] = [];
	const onLog = (e: Event) => log.push((e as CustomEvent<Logged>).detail);
	window.addEventListener("ads:prebid", onLog);
	return { log, stop: () => window.removeEventListener("ads:prebid", onLog) };
}

const entries = (log: Logged[], type: string) =>
	log.filter((e) => e.type === type);
const payloadsOf = (log: Logged[], type: string) =>
	entries(log, type).map((e) => e.payload);
const winsIn = (log: Logged[]) => entries(log, "hb:bidWon");
const winsFor = (log: Logged[], code: string) =>
	winsIn(log).filter((e) => e.payload.adUnitCode === code);

const frameIn = (id: string) =>
	document.getElementById(id)?.querySelector("iframe") ?? null;
const framesIn = (id: string) =>
	document.getElementById(id)?.querySelectorAll("iframe").length ?? 0;
const barsIn = (id: string) =>
	(document.getElementById(id)?.textContent ?? "").split(EMPTY_SLOT_TEXT)
		.length - 1;

const lineItemSoon: DelayedAnswer = {
	status: 200,
	body: ownLineItem(),
	headersMs: FAST_ANSWER_MS,
};
const noLineItem: DelayedAnswer = { status: 204, headersMs: FAST_ANSWER_MS };

/** `/api/bid` answers every request the same way, on the fake clock. */
function ownAdServer(answer: DelayedAnswer) {
	const fetch = delayedFetch(answer);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

/** The side box (300×250) and the top banner get their own `/api/bid` answer. */
function ownAdServerPerSlot(box: DelayedAnswer, banner: DelayedAnswer): void {
	const boxFetch = delayedFetch(box);
	const bannerFetch = delayedFetch(banner);
	vi.stubGlobal(
		"fetch",
		vi.fn((url: RequestInfo | URL, init?: RequestInit) =>
			String(url).includes("size=300x250")
				? boxFetch(url, init)
				: bannerFetch(url, init),
		),
	);
}

/** Starts a call and lets it reach `requestBids` (the own ad server's fast answer is in by then). */
async function start(call: Promise<unknown>): Promise<void> {
	await vi.advanceTimersByTimeAsync(SHORT_MS);
	await call;
}

/** The bidders of auction `index` answer: Prebid calls its `bidsBackHandler`. */
function biddersAnswer(pbjs: FakePbjs, index: number): Promise<void> {
	return pbjs.requestBids.mock.calls[index][0].bidsBackHandler();
}

describe("our own line item is drawn without waiting for the bidders (AFE-R76 F)", () => {
	let pbjs: FakePbjs;
	let log: Logged[];
	let stopLog: () => void;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		Object.assign(pbjs, { getBidResponsesForAdUnitCode: () => ({ bids: [] }) });
		Object.assign(window, { pbjs, __adslog: [] });
		({ log, stop: stopLog } = recordLog());
	});

	afterEach(() => {
		stopLog();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
		Reflect.deleteProperty(window, "__adslog");
	});

	it("a line item is drawn and counted before the bidders answer, and their answer changes nothing", async () => {
		ownAdServer(lineItemSoon);
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());

		const early = frameIn(TOP);
		expect(early).not.toBeNull();
		expect(payloadsOf(log, "hb:directSold:shown")).toEqual([
			{ adUnitCodes: [TOP] },
		]);
		await loadAdFrames();
		expect(winsFor(log, TOP)).toHaveLength(1);

		await answerAuction(pbjs, 0);
		expect(frameIn(TOP)).toBe(early);
		expect(creativeIn(early)).toContain("own ad");
		expect(winsIn(log)).toHaveLength(1);
	});

	it("a slot with a line item is drawn early; the other waits for its bid, and only it is in the bids log", async () => {
		ownAdServerPerSlot(noLineItem, lineItemSoon);
		answerWithBids(pbjs);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds } = await loadModule();
		await start(initAds());

		const early = frameIn(TOP);
		expect(early).not.toBeNull();
		expect(frameIn(SIDE)).toBeNull();

		await answerAuction(pbjs, 0);
		expect(frameIn(TOP)).toBe(early);
		expect(frameIn(SIDE)).not.toBeNull();
		expect(winsFor(log, TOP)).toHaveLength(1);
		expect(winsFor(log, TOP)[0].payload).toMatchObject({ bidder: "adtell" });
		expect(winsFor(log, SIDE)).toHaveLength(1);
		expect(payloadsOf(log, "hb:bidsBackHandler")).toEqual([
			{
				adUnitCodes: [SIDE],
				winners: [expect.objectContaining({ adUnitCode: SIDE })],
			},
		]);
	});

	it("a slot drawn early keeps its ad when the other slot ends as the empty bar", async () => {
		ownAdServerPerSlot(noLineItem, lineItemSoon);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds } = await loadModule();
		await start(initAds());
		const early = frameIn(TOP);
		expect(early).not.toBeNull();

		await answerAuction(pbjs, 0);
		expect(frameIn(TOP)).toBe(early);
		expect(barsIn(TOP)).toBe(0);
		expect(barsIn(SIDE)).toBe(1);
		expect(winsIn(log)).toHaveLength(1);
	});

	it("with every slot drawn early the auction ends as soon as the bidders answer: a queued Refresh skips the late pass", async () => {
		ownAdServer(lineItemSoon);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await start(refreshAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);

		await biddersAnswer(pbjs, 0);
		await vi.advanceTimersByTimeAsync(LATE_PASS_MS - 1);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("an own answer slower than the bids is drawn once, when it comes", async () => {
		ownAdServer({
			status: 200,
			body: ownLineItem(),
			headersMs: SLOW_ANSWER_MS,
		});
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		const handled = biddersAnswer(pbjs, 0);
		expect(frameIn(TOP)).toBeNull();

		await vi.advanceTimersByTimeAsync(SLOW_ANSWER_MS);
		await handled;
		await loadAdFrames();
		expect(framesIn(TOP)).toBe(1);
		expect(creativeIn(frameIn(TOP))).toContain("own ad");
		expect(winsIn(log)).toHaveLength(1);
		// The bids decided nothing here: the slot is not logged as their winner too
		expect(payloadsOf(log, "hb:bidsBackHandler")).toEqual([]);
	});

	it("the boot's answer, in while Prebid still downloads, is drawn as soon as the auction starts", async () => {
		ownAdServer(lineItemSoon);
		const loading = fakePbjs(false);
		Object.assign(loading, {
			getBidResponsesForAdUnitCode: () => ({ bids: [] }),
		});
		Object.assign(window, { pbjs: loading });
		mountSlot(TOP);
		const { initAds } = await loadModule();
		const done = initAds();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		const script = [...document.querySelectorAll("script")].find((s) =>
			/\/prebid\/prebid\.js$/.test(s.src),
		);
		expect(script).toBeDefined();
		expect(frameIn(TOP)).toBeNull();

		script?.dispatchEvent(new Event("load"));
		await done;
		await vi.advanceTimersByTimeAsync(0);
		expect(loading.requestBids).toHaveBeenCalledTimes(1);
		expect(frameIn(TOP)).not.toBeNull();
	});

	it("a 503 from our own ad server draws nothing early, and the bidder's ad comes as before", async () => {
		ownAdServer({ status: 503, headersMs: FAST_ANSWER_MS });
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		expect(frameIn(TOP)).toBeNull();
		expect(barsIn(TOP)).toBe(0);
		expect(entries(log, "hb:directSold:shown")).toEqual([]);

		await answerAuction(pbjs, 0);
		expect(frameIn(TOP)).not.toBeNull();
		expect(winsFor(log, TOP)[0].payload).toMatchObject({ bidder: "other" });
	});

	it("a line item that cannot be shown ends as one empty bar and no win", async () => {
		ownAdServer({
			status: 200,
			body: { ...ownLineItem(), adm: " " },
			headersMs: FAST_ANSWER_MS,
		});
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		await vi.advanceTimersByTimeAsync(SHORT_MS);

		expect(frameIn(TOP)).toBeNull();
		expect(barsIn(TOP)).toBe(1);
		expect(winsIn(log)).toHaveLength(0);
	});

	it("an early ad whose frame never answers becomes the bar, and this auction does not refill it", async () => {
		ownAdServer(lineItemSoon);
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		playAdFrames("silent");
		await biddersAnswer(pbjs, 0);
		await vi.advanceTimersByTimeAsync(AD_FRAME_RENDER_TIMEOUT_MS);
		playAdFrames();

		expect(frameIn(TOP)).toBeNull();
		expect(barsIn(TOP)).toBe(1);
		expect(winsIn(log)).toHaveLength(0);
	});

	it("a fill-empty boot draws early only the empty slots; a filled slot is left as it is", async () => {
		ownAdServer(lineItemSoon);
		const shown = document.createElement("div");
		mountSlot(TOP).append(shown);
		mountSlot(SIDE);
		const { initAds } = await loadModule();
		await start(initAds());

		expect(frameIn(SIDE)).not.toBeNull();
		expect(document.getElementById(TOP)?.firstChild).toBe(shown);
		expect(frameIn(TOP)).toBeNull();
	});

	it("a Refresh clicked mid-auction runs after it and draws its own line item early too", async () => {
		ownAdServer(lineItemSoon);
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await loadAdFrames();
		const first = frameIn(TOP);
		await start(refreshAds());

		await biddersAnswer(pbjs, 0);
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		await loadAdFrames();

		expect(frameIn(TOP)).not.toBe(first);
		expect(framesIn(TOP)).toBe(1);
		expect(winsFor(log, TOP)).toHaveLength(2);
	});

	it("an answer that comes after its auction failed draws nothing: only the next auction's ad shows", async () => {
		ownAdServer({
			status: 200,
			body: ownLineItem(),
			headersMs: SLOW_ANSWER_MS,
		});
		pbjs.requestBids.mockImplementationOnce(() => {
			throw new Error("bidder crashed");
		});
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		const failed = initAds().then(
			() => "ok",
			() => "failed",
		);
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(await failed).toBe("failed");
		await start(refreshAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(SLOW_ANSWER_MS);
		await loadAdFrames();
		expect(framesIn(TOP)).toBe(1);
		expect(entries(log, "hb:directSold:shown")).toHaveLength(1);
		expect(winsIn(log)).toHaveLength(1);
	});

	it("an early draw that throws leaves that slot as the empty bar, draws the next one, and the auction still ends", async () => {
		ownAdServer(lineItemSoon);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds, refreshAds } = await loadModule();
		// The first ad frame's channel fails; the second one works
		const Channel = globalThis.MessageChannel;
		let channels = 0;
		vi.stubGlobal(
			"MessageChannel",
			class extends Channel {
				constructor() {
					super();
					channels += 1;
					if (channels === 1) throw new Error("no channel");
				}
			},
		);
		await start(initAds());
		await loadAdFrames();

		expect(payloadsOf(log, "hb:auctionError")).toEqual([
			{ message: "Error: no channel" },
		]);
		const slots = [TOP, SIDE];
		expect(slots.map(barsIn).sort()).toEqual([0, 1]);
		expect(slots.map(framesIn).sort()).toEqual([0, 1]);
		expect(winsIn(log)).toHaveLength(1);

		// The bids do not redraw the failed slot or count it again
		await biddersAnswer(pbjs, 0);
		await loadAdFrames();
		expect(slots.map(barsIn).sort()).toEqual([0, 1]);
		expect(slots.map(framesIn).sort()).toEqual([0, 1]);
		expect(winsIn(log)).toHaveLength(1);
		expect(payloadsOf(log, "hb:auctionError")).toHaveLength(1);
		await start(refreshAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("a bids answer that comes after a newer auction started draws none of its bids over it", async () => {
		ownAdServer(noLineItem);
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		const firstId = lastAuctionId(pbjs);
		// Prebid never answered the first auction in time: the watchdog ended it
		await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
		await start(refreshAds());
		const secondId = lastAuctionId(pbjs);
		expect(secondId).not.toBe(firstId);
		// Each auction has its own bid, as Prebid keeps them
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: (code: string) => ({
				bids: [
					bidFor(code, "stale-ad", firstId),
					bidFor(code, "new-ad", secondId),
				],
			}),
		});
		await answerAuction(pbjs, 1);
		const shown = frameIn(TOP);
		expect(shown).not.toBeNull();

		await answerAuction(pbjs, 0);
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(frameIn(TOP)).toBe(shown);
		expect(barsIn(TOP)).toBe(0);
		expect(winsIn(log)).toHaveLength(1);
	});

	it("a late pass whose auction was superseded meanwhile draws no empty bar", async () => {
		ownAdServer(noLineItem);
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await start(refreshAds());
		// The bidders answer (nothing) just before the watchdog; the late pass is due just after it
		await vi.advanceTimersByTimeAsync(
			WATCHDOG_MS - LATE_PASS_MS - 2 * SHORT_MS,
		);
		await biddersAnswer(pbjs, 0);
		// Not superseded yet: the late pass is still ahead of the watchdog's new auction
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		expect(barsIn(TOP)).toBe(0);
		await vi.advanceTimersByTimeAsync(LATE_PASS_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);

		expect(barsIn(TOP)).toBe(0);
	});

	it("a bids answer after the watchdog, with no newer auction, still fills the slot", async () => {
		ownAdServer(noLineItem);
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);

		await answerAuction(pbjs, 0);
		expect(frameIn(TOP)).not.toBeNull();
		expect(winsIn(log)).toHaveLength(1);
	});
});
