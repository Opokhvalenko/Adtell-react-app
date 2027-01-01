import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { creativeIn, playAdFrames } from "@/test/adFrame";
import { REQUEST_TIMEOUT_MS } from "../../../modules/ownAdServer.js";
import {
	AD_FRAME_SRC,
	AUCTION_WATCHDOG_MS,
	EMPTY_SLOT_TEXT,
} from "../../../modules/prebid.auction.js";
import AuctionStats from "./AuctionStats";
import {
	answerAuction,
	answerAuctionLater,
	answerWithBids,
	bidFor,
	type DelayedAnswer,
	delayedFetch,
	FAST_ANSWER_MS,
	type FakePbjs,
	fakePbjs,
	HANGING_MS,
	lastAuctionId,
	loadAdFrames,
	loadModule,
	mountSlot,
	ownLineItem,
	SHORT_MS,
	SLOW_ANSWER_MS,
	WATCHDOG_MARGIN_MS,
	WATCHDOG_MS,
} from "./adsTestUtils";
import { AUCTION_TEXT } from "./auctionText";

const TOP = "ad-top-adtelligent";
const SIDE = "ad-right-bidmatic";
const INLINE = "ad-mobile-bidmatic";

type Logged = { type: string; payload: Record<string, unknown> };

/** Every `ads:prebid` entry the module logs (what Ad Demo's table reads), until `stop()`. */
function recordLog(): { log: Logged[]; stop: () => void } {
	const log: Logged[] = [];
	const onLog = (e: Event) => log.push((e as CustomEvent<Logged>).detail);
	window.addEventListener("ads:prebid", onLog);
	return { log, stop: () => window.removeEventListener("ads:prebid", onLog) };
}

const winsIn = (log: Logged[]) => log.filter((e) => e.type === "hb:bidWon");

/** `/api/bid` answers with a line item (direct-sold) or 204 (none). */
function ownAdServer(answer: "line-item" | "none", cpm = 5) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string) => {
			if (String(url).startsWith("/api/bid") && answer === "line-item")
				return new Response(JSON.stringify(ownLineItem(cpm)), { status: 200 });
			return new Response(null, { status: 204 });
		}),
	);
}

/** The box (300×250) and the top banner get their own `/api/bid` answer. */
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

/** Starts a call and lets it reach `requestBids`. */
async function start(call: Promise<unknown>): Promise<void> {
	await vi.advanceTimersByTimeAsync(SHORT_MS);
	await call;
}

const frameIn = (id: string) =>
	document.getElementById(id)?.querySelector("iframe") ?? null;

describe("a rendered winner is reported as a win (LIVE-09)", () => {
	let pbjs: FakePbjs;
	let bidWon: ReturnType<typeof vi.fn>;
	let log: Logged[];
	let stopLog: () => void;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: () => ({ bids: [] }),
		});
		bidWon = vi.fn();
		// The module keeps its log on window; Ad Demo replays it, so each test starts empty
		Object.assign(window, { pbjs, __analytics: { bidWon }, __adslog: [] });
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
		Reflect.deleteProperty(window, "__analytics");
		Reflect.deleteProperty(window, "__adslog");
	});

	it("a direct-sold line item (only `bidderCode`, as the own ad server sends it) is one win", async () => {
		ownAdServer("line-item", 5);
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		expect(frameIn(TOP)).not.toBeNull();
		expect(winsIn(log)).toHaveLength(1);
		expect(winsIn(log)[0].payload).toMatchObject({
			adUnitCode: TOP,
			bidder: "adtell",
			cpm: 5,
			currency: "USD",
			source: "adtell-render",
		});
		expect(bidWon).toHaveBeenCalledTimes(1);
		expect(bidWon).toHaveBeenCalledWith({
			adUnitCode: TOP,
			bidder: "adtell",
			adapter: "adtell",
			cpm: 5,
			cur: "USD",
			creativeId: "li-1",
		});
	});

	it("two slots won by $5 line items: two Direct wins, and Ad Demo averages their CPM", async () => {
		ownAdServer("line-item", 5);
		render(<AuctionStats />);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds } = await loadModule();
		await act(() => start(initAds()));
		await act(() => answerAuction(pbjs, 0));

		expect(winsIn(log)).toHaveLength(2);
		expect(bidWon).toHaveBeenCalledTimes(2);
		const wins = screen.getByText(AUCTION_TEXT.wins).parentElement;
		expect(wins && within(wins).getByText("2")).toBeInTheDocument();
		// Our own server's wins count in the average like any other win
		const avgCpm = screen.getByText(AUCTION_TEXT.avgCpm).parentElement;
		expect(avgCpm && within(avgCpm).getByText("5.00")).toBeInTheDocument();
		expect(screen.getAllByText(AUCTION_TEXT.direct)).toHaveLength(2);
		expect(screen.queryByText(AUCTION_TEXT.noWins)).toBeNull();
	});

	it("an Adtelligent bid that fills a slot after the late pass is one win", async () => {
		ownAdServer("none");
		let late = false;
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: (code: string) => ({
				bids: late
					? [
							{
								...bidFor(code, "adt", lastAuctionId(pbjs)),
								bidder: "adtelligent",
								bidderCode: "adtelligent",
							},
						]
					: [],
			}),
		});
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		late = true;
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		playAdFrames();

		expect(frameIn(TOP)).not.toBeNull();
		expect(bidWon).toHaveBeenCalledTimes(1);
		expect(bidWon.mock.calls[0][0]).toMatchObject({ bidder: "adtelligent" });
	});

	it.each([SIDE, INLINE])(
		"%s prefers Bidmatic over a higher Adtelligent bid",
		async (slotId) => {
			ownAdServer("none");
			const auctionId = () => lastAuctionId(pbjs);
			Object.assign(pbjs, {
				getBidResponsesForAdUnitCode: (code: string) => ({
					bids: [
						{
							...bidFor(code, "adt", auctionId()),
							bidder: "adtelligent",
							bidderCode: "adtelligent",
							cpm: 2,
						},
						{
							...bidFor(code, "bdm", auctionId()),
							bidder: "bidmatic",
							bidderCode: "bidmatic",
							cpm: 1,
						},
					],
				}),
			});
			mountSlot(slotId);
			const { initAds } = await loadModule();
			await start(initAds());
			await answerAuction(pbjs, 0);

			expect(frameIn(slotId)).not.toBeNull();
			expect(bidWon).toHaveBeenCalledTimes(1);
			expect(bidWon.mock.calls[0][0]).toMatchObject({ bidder: "bidmatic" });
		},
	);

	it("our own ad's log entry carries the id of its auction", async () => {
		ownAdServer("line-item");
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		const auctionId = lastAuctionId(pbjs);
		expect(auctionId).toBeTruthy();
		expect(winsIn(log).map((e) => e.payload)).toEqual([
			expect.objectContaining({ bidder: "adtell", auctionId }),
		]);
	});

	it("Refresh during an auction: each auction reports its own wins once", async () => {
		ownAdServer("none");
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		// Clicked while the first auction still runs: queued, runs right after it
		await start(refreshAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		await answerAuction(pbjs, 0);
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		await answerAuction(pbjs, 1);

		const ids = winsIn(log).map((e) => e.payload.auctionId);
		expect(ids).toHaveLength(2);
		expect(new Set(ids).size).toBe(2);
		expect(bidWon).toHaveBeenCalledTimes(2);
	});

	it("a programmatic winner is reported with its own bidder and the prebid adapter", async () => {
		ownAdServer("none");
		answerWithBids(pbjs);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		expect(bidWon).toHaveBeenCalledTimes(1);
		expect(bidWon.mock.calls[0][0]).toMatchObject({
			bidder: "other",
			adapter: "prebid",
			cpm: 1,
		});
		expect(winsIn(log)[0].payload.auctionId).toBe(lastAuctionId(pbjs));
	});

	it("a line item that comes after 1.5 s fills the slot when no bidder bid (AFE-R77)", async () => {
		vi.stubGlobal(
			"fetch",
			delayedFetch({
				status: 200,
				body: ownLineItem(),
				headersMs: SLOW_ANSWER_MS,
			}),
		);
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuctionLater(pbjs, 0, SLOW_ANSWER_MS);

		expect(frameIn(TOP)).not.toBeNull();
		expect(document.getElementById(TOP)?.textContent).not.toContain(
			EMPTY_SLOT_TEXT,
		);
		expect(bidWon).toHaveBeenCalledTimes(1);
		expect(bidWon.mock.calls[0][0]).toMatchObject({ bidder: "adtell" });
	});

	it("two slots: a slow and a fast line item both show, after the slow one comes", async () => {
		ownAdServerPerSlot(
			{ status: 200, body: ownLineItem(), headersMs: SLOW_ANSWER_MS },
			{ status: 200, body: ownLineItem(), headersMs: FAST_ANSWER_MS },
		);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds } = await loadModule();
		await start(initAds());
		// `/api/bid` went out when the auction started, at fake time 0; `start` moved 400 ms on
		const handled = pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		// Past the fast answer, before the slow one: no slot renders yet (one answer for all)
		await vi.advanceTimersByTimeAsync(SLOW_ANSWER_MS - SHORT_MS - 1);
		expect(frameIn(TOP)).toBeNull();
		expect(frameIn(SIDE)).toBeNull();

		await vi.advanceTimersByTimeAsync(1);
		await handled;
		await loadAdFrames();
		expect(frameIn(TOP)).not.toBeNull();
		expect(frameIn(SIDE)).not.toBeNull();
		expect(winsIn(log)).toHaveLength(2);
	});

	it("two slots: one server answer hangs, the other slot still shows its line item at the limit", async () => {
		ownAdServerPerSlot(
			{ status: 200, body: ownLineItem(), headersMs: FAST_ANSWER_MS },
			{ status: 200, body: ownLineItem(), headersMs: HANGING_MS },
		);
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuctionLater(pbjs, 0, REQUEST_TIMEOUT_MS);

		expect(frameIn(SIDE)).not.toBeNull();
		expect(frameIn(TOP)).toBeNull();
		expect(document.getElementById(TOP)?.textContent).toContain(
			EMPTY_SLOT_TEXT,
		);
		expect(winsIn(log)).toHaveLength(1);
	});

	it("a line item 1 ms before the limit renders, and a Refresh queued meanwhile runs once, with no extra auction after it", async () => {
		vi.stubGlobal(
			"fetch",
			delayedFetch({
				status: 200,
				body: ownLineItem(),
				headersMs: REQUEST_TIMEOUT_MS - 1,
			}),
		);
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await start(refreshAds());
		// `/api/bid` went out when the auction started, at fake time 0; each `start` moved 400 ms on
		const elapsed = 2 * SHORT_MS;
		const handled = pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		// Just before the answer: the first auction still holds the guard
		await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 2 - elapsed);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		expect(frameIn(TOP)).toBeNull();

		await vi.advanceTimersByTimeAsync(1);
		await handled;
		await loadAdFrames();
		expect(frameIn(TOP)).not.toBeNull();
		expect(bidWon.mock.calls[0][0]).toMatchObject({ bidder: "adtell" });
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("the test clock's watchdog sits just past the module's", () => {
		expect(WATCHDOG_MS).toBe(AUCTION_WATCHDOG_MS + WATCHDOG_MARGIN_MS);
	});

	it("a slot that ends as the empty bar is not a win", async () => {
		ownAdServer("none");
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		expect(document.getElementById(TOP)?.textContent).toContain(
			EMPTY_SLOT_TEXT,
		);
		expect(winsIn(log)).toHaveLength(0);
		expect(bidWon).not.toHaveBeenCalled();
	});

	it("a winner that cannot be shown is not a win", async () => {
		ownAdServer("none");
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: (code: string) => ({
				bids: [{ ...bidFor(code, "x", lastAuctionId(pbjs)), ad: " " }],
			}),
		});
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		expect(frameIn(TOP)).toBeNull();
		expect(bidWon).not.toHaveBeenCalled();
	});

	it("a slot removed from the page mid-auction is not a win", async () => {
		ownAdServer("line-item");
		const el = mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		el.remove();
		await answerAuction(pbjs, 0);

		expect(bidWon).not.toHaveBeenCalled();
		expect(winsIn(log)).toHaveLength(0);
	});

	it("a late programmatic winner renders once and is reported once", async () => {
		ownAdServer("none");
		let late = false;
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: (code: string) => ({
				bids: late ? [bidFor(code, "late", lastAuctionId(pbjs))] : [],
			}),
		});
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		const handled = pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		late = true;
		await handled;
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		playAdFrames();

		expect(
			document.getElementById(TOP)?.querySelectorAll("iframe"),
		).toHaveLength(1);
		expect(bidWon).toHaveBeenCalledTimes(1);
	});

	it("a failing stats reporter never breaks the ads", async () => {
		ownAdServer("line-item");
		bidWon.mockImplementation(() => {
			throw new Error("analytics down");
		});
		mountSlot(TOP);
		mountSlot(SIDE);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		// The first slot's report throws: the second slot is still rendered
		expect(frameIn(TOP)).not.toBeNull();
		expect(frameIn(SIDE)).not.toBeNull();
		expect(winsIn(log)).toHaveLength(2);
		// The auction finished: the next one runs
		await start(refreshAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("without the analytics module (reporting off) the ad still renders", async () => {
		Reflect.deleteProperty(window, "__analytics");
		ownAdServer("line-item");
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		expect(frameIn(TOP)).not.toBeNull();
		expect(winsIn(log)).toHaveLength(1);
	});

	it("an auction Prebid never answers reports no win and still releases the guard", async () => {
		ownAdServer("line-item");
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
		await vi.advanceTimersByTimeAsync(WATCHDOG_MS);

		expect(bidWon).not.toHaveBeenCalled();
		expect(frameIn(TOP)).toBeNull();
		await start(refreshAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});
});

describe("only this auction's bids can win (AFE-R36)", () => {
	let pbjs: FakePbjs;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		Object.assign(window, { pbjs });
		ownAdServer("none");
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
	});

	/** Prebid's cache after auction 1: its bid stays there, next to whatever auction 2 brings. */
	function cacheWith(old: ReturnType<typeof bidFor>, fresh: () => object[]) {
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: () => ({ bids: [old, ...fresh()] }),
		});
	}

	it("a higher bid left from the previous auction does not win after Refresh", async () => {
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		const firstId = lastAuctionId(pbjs);
		const old = { ...bidFor(TOP, "old", firstId), cpm: 9, ad: "<b>old</b>" };
		cacheWith(old, () => [
			{ ...bidFor(TOP, "new", lastAuctionId(pbjs)), cpm: 1, ad: "<b>new</b>" },
		]);
		await answerAuction(pbjs, 0);

		await start(refreshAds());
		expect(lastAuctionId(pbjs)).not.toBe(firstId);
		await answerAuction(pbjs, 1);

		expect(frameIn(TOP)?.getAttribute("src")).toBe(AD_FRAME_SRC);
		expect(creativeIn(frameIn(TOP))).toContain("<b>new</b>");
	});

	it("with no bid in this auction the slot gets the empty bar, not the old bid", async () => {
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		const old = {
			...bidFor(TOP, "old", lastAuctionId(pbjs)),
			bidderCode: "adtelligent",
			bidder: "adtelligent",
		};
		cacheWith(old, () => []);
		await answerAuction(pbjs, 0);
		expect(frameIn(TOP)).not.toBeNull();

		await start(refreshAds());
		await answerAuction(pbjs, 1);

		expect(frameIn(TOP)).toBeNull();
		expect(document.getElementById(TOP)?.textContent).toContain(
			EMPTY_SLOT_TEXT,
		);
	});

	it("without crypto.randomUUID every auction still gets its own id", async () => {
		vi.stubGlobal("crypto", undefined);
		mountSlot(TOP);
		answerWithBids(pbjs);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		await start(refreshAds());

		const [a, b] = pbjs.requestBids.mock.calls.map(([args]) => args.auctionId);
		expect(a).toEqual(expect.any(String));
		expect(a).not.toBe(b);
	});

	it("every auction gets its own id, passed to Prebid", async () => {
		mountSlot(TOP);
		answerWithBids(pbjs);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		await start(refreshAds());

		const [a, b] = pbjs.requestBids.mock.calls.map(([args]) => args.auctionId);
		expect(a).toEqual(expect.any(String));
		expect(b).toEqual(expect.any(String));
		expect(a).not.toBe(b);
	});
});

describe("winPayload (a win inside the backend's limits)", () => {
	it("keeps every field inside the analytics schema", async () => {
		const { winPayload, WIN_LIMITS } = await loadModule();
		const cases: Array<[Record<string, unknown>, Record<string, unknown>]> = [
			[
				{ adUnitCode: "a", bidderCode: "adtell", cpm: 5, creativeId: "li-1" },
				{
					bidder: "adtell",
					adapter: "adtell",
					cpm: 5,
					cur: "USD",
					creativeId: "li-1",
				},
			],
			[
				{ bidder: "x", cpm: 5000, currency: "usd" },
				{ cpm: WIN_LIMITS.maxCpm, cur: "USD" },
			],
			[
				{ bidder: "x", cpm: -3, currency: "EURO" },
				{ cpm: 0, cur: "USD" },
			],
			[
				{ bidder: "x", cpm: "abc" },
				{ cpm: 0, cur: "USD" },
			],
			[
				{ bidder: "x", cpm: "2.5", cur: "EUR" },
				{ cpm: 2.5, cur: "EUR" },
			],
			[{}, { bidder: "", adapter: "prebid", adUnitCode: "", creativeId: "" }],
			// pickWinner reads bidderCode first; an empty bidder does not hide it
			[
				{ bidder: "", bidderCode: "adtell" },
				{ bidder: "adtell", adapter: "adtell" },
			],
			[
				{ bidder: "Біддер-😀", cpm: 1 },
				{ bidder: "Біддер-😀", adapter: "prebid" },
			],
		];
		for (const [winner, expected] of cases) {
			expect(winPayload(winner)).toMatchObject(expected);
		}
	});

	it("cuts by character, never inside an emoji", async () => {
		const { winPayload, WIN_LIMITS } = await loadModule();
		const p = winPayload({ bidder: "😀".repeat(70) });
		// Whole emoji only: no lone surrogate left at the cut
		expect(p.bidder).toBe("😀".repeat(WIN_LIMITS.maxBidder));
	});

	it("cuts long strings to the backend's maximum length", async () => {
		const { winPayload, WIN_LIMITS } = await loadModule();
		const long = "x".repeat(500);
		const p = winPayload({ adUnitCode: long, bidder: long, creativeId: long });
		expect(p.adUnitCode).toHaveLength(WIN_LIMITS.maxAdUnitCode);
		expect(p.bidder).toHaveLength(WIN_LIMITS.maxBidder);
		expect(p.creativeId).toHaveLength(WIN_LIMITS.maxCreativeId);
	});
});
