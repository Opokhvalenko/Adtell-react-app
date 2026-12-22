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

/** How far the test clock goes past the module's watchdog. */
export const WATCHDOG_MARGIN_MS = 100;
/**
 * Past the auction watchdog (`AUCTION_WATCHDOG_MS` in the module, 5000 ms). A literal, so this
 * file never loads the module itself; a test in winTracking pins it to the module's value.
 */
export const WATCHDOG_MS = 5000 + WATCHDOG_MARGIN_MS;

/** Slower than the old 800 ms `/api/bid` limit, well inside the new one (AFE-R77). */
export const SLOW_ANSWER_MS = 1500;
/** A fast `/api/bid` answer, as most are (prod 22.12: about 0.2 s). */
export const FAST_ANSWER_MS = 200;
/** Far past any limit: a server that never answers. */
export const HANGING_MS = 60_000;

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
	await loadAdFrames();
}

/** Markup frames load and answer as in a browser (jsdom loads no frame). */
export async function loadAdFrames(): Promise<void> {
	playAdFrames();
	await vi.advanceTimersByTimeAsync(SHORT_MS);
	playAdFrames();
}

/** How the own ad server answers one `/api/bid` request in `delayedFetch`. */
export type DelayedAnswer = {
	/** HTTP status; 204, 205 and 304 never carry a body. */
	status: number;
	/** JSON body, sent when the status allows one. */
	body?: unknown;
	/** When the status and headers arrive, from the request. */
	headersMs: number;
	/** How much longer the body takes after the headers. */
	bodyMs?: number;
};

const NO_BODY_STATUSES = new Set([204, 205, 304]);

const abortError = (): DOMException =>
	new DOMException("The operation was aborted.", "AbortError");

/**
 * A `fetch` stand-in that answers later, on the fake clock, and honours `init.signal` like the
 * browser: an abort before the headers rejects the call, an abort during the body fails `json()`.
 * One gap: an abort after the whole body arrived but before `json()` read it still succeeds here
 * (the browser would fail it); the module clears its timer before that can happen.
 */
export function delayedFetch(answer: DelayedAnswer) {
	return vi.fn(
		(_url: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
			new Promise<Response>((resolve, reject) => {
				const signal = init?.signal;
				if (signal?.aborted) {
					reject(abortError());
					return;
				}
				const text =
					answer.body === undefined || NO_BODY_STATUSES.has(answer.status)
						? null
						: JSON.stringify(answer.body);
				let bodyDone = false;
				let bodyFail: (() => void) | undefined;
				const stream =
					text === null
						? null
						: new ReadableStream<Uint8Array>({
								start(controller) {
									const timer = setTimeout(
										() => {
											bodyDone = true;
											controller.enqueue(new TextEncoder().encode(text));
											controller.close();
										},
										answer.headersMs + (answer.bodyMs ?? 0),
									);
									bodyFail = () => {
										clearTimeout(timer);
										controller.error(abortError());
									};
								},
							});
				const headers = setTimeout(
					() => resolve(new Response(stream, { status: answer.status })),
					answer.headersMs,
				);
				signal?.addEventListener(
					"abort",
					() => {
						clearTimeout(headers);
						reject(abortError());
						if (!bodyDone) bodyFail?.();
					},
					{ once: true },
				);
			}),
	);
}

/**
 * Answers the auction number `index` (0-based) while the own ad server may still be answering:
 * the handler is not awaited first (it waits for `/api/bid`, which only fake time can end).
 */
export async function answerAuctionLater(
	pbjs: FakePbjs,
	index: number,
	ms: number,
): Promise<void> {
	const handled = pbjs.requestBids.mock.calls[index][0].bidsBackHandler();
	await vi.advanceTimersByTimeAsync(ms);
	await handled;
	await loadAdFrames();
}
