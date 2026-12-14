import { vi } from "vitest";
import { playAdFrames, stubSyncAdFrameChannel } from "@/test/adFrame";

export type RequestBidsArgs = {
	adUnitCodes: string[];
	auctionId?: string;
	bidsBackHandler: () => Promise<void>;
	ortb2?: {
		site?: { page?: string; ext?: { data?: { section?: string } } };
	};
};

/** A Prebid stand-in: the queue runs at once, auctions are recorded and answer only when told. */
export function fakePbjs(libLoaded = true) {
	return {
		libLoaded,
		que: { push: (fn: () => void) => fn() } as {
			push: (fn: () => void) => void;
		},
		setConfig: vi.fn(),
		onEvent: vi.fn(),
		addAdUnits: vi.fn(),
		removeAdUnit: vi.fn(),
		setTargetingForGPTAsync: vi.fn(),
		requestBids: vi.fn((_args: RequestBidsArgs) => {}),
	};
}

export type FakePbjs = ReturnType<typeof fakePbjs>;

/** A fresh module per test: the one-time setup and the auction guard live in module scope. */
export async function loadModule() {
	vi.resetModules();
	stubSyncAdFrameChannel();
	return import("../../../modules/prebid.auction.js");
}

export function mountSlot(id: string): HTMLDivElement {
	const el = document.createElement("div");
	el.id = id;
	document.body.append(el);
	return el;
}

/** Past the auction watchdog (BIDDER_TIMEOUT + 4500 ms in the module). */
export const WATCHDOG_MS = 5100;

/** Long enough for the late pass (250 ms), well short of the auction watchdog. */
export const SHORT_MS = 400;

/** Runs a call to the end, with the idle waits and timers it schedules. */
export async function settle<T>(call: Promise<T>): Promise<T> {
	await vi.runAllTimersAsync();
	return call;
}

/** The id the module gave its latest auction (real Prebid puts it on every bid of that auction). */
export function lastAuctionId(pbjs: FakePbjs): string | undefined {
	return pbjs.requestBids.mock.calls.at(-1)?.[0].auctionId;
}

/** A winning bid for `code` that renders as an ad frame. */
export function bidFor(code: string, adId = `ad-${code}`, auctionId?: string) {
	return {
		adId,
		auctionId,
		adUnitCode: code,
		bidder: "other",
		bidderCode: "other",
		cpm: 1,
		width: 300,
		height: 250,
		ad: "<b>ad</b>",
	};
}

/** Every slot answers with its own bid, from the latest auction. */
export function answerWithBids(pbjs: FakePbjs): void {
	Object.assign(pbjs, {
		getBidResponsesForAdUnitCode: (code: string) => ({
			bids: [bidFor(code, `ad-${code}`, lastAuctionId(pbjs))],
		}),
	});
}

/** The own ad server's answer for `/api/bid`, as the backend sends it. */
export function ownLineItem(cpm = 5) {
	return { adm: "<b>own ad</b>", w: 300, h: 250, cpm, lineItemId: "li-1" };
}

/** Answers the auction number `index` (0-based) and lets its render and guard finish. */
export async function answerAuction(
	pbjs: FakePbjs,
	index: number,
): Promise<void> {
	await pbjs.requestBids.mock.calls[index][0].bidsBackHandler();
	// Markup frames load and answer as in a browser (jsdom loads no frame)
	playAdFrames();
	await vi.advanceTimersByTimeAsync(SHORT_MS);
	playAdFrames();
}
