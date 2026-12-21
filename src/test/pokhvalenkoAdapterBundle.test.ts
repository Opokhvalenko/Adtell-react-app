/**
 * Our own Prebid bidder `pokhvalenko`, tested in the bundle the site ships (public/prebid/prebid.js).
 *
 * The adapter's source and unit tests live in the Prebid.js fork; a copy here would test the copy.
 * So these tests load the real bundle into jsdom and run real auctions through Prebid's public API
 * (`addAdUnits`, `requestBids`), the way the site does, against a stub server. The contract they
 * check is docs/ads/POKHVALENKO_ADAPTER.md.
 */
import { runInThisContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isRecord } from "@/lib/isRecord";
import { BUNDLE_PATH, readShippedPrebid } from "./prebidBundleFile";

const DOC = "docs/ads/POKHVALENKO_ADAPTER.md";
const BIDDER = "pokhvalenko";
const ENDPOINT = "https://prebid.pokhvalenko.ua/auction";

const AID = 350975;
const OTHER_AID = 350976;
const MEDIUM_RECTANGLE: [number, number] = [300, 250];
const LEADERBOARD: [number, number] = [728, 90];
const TOP_UNIT = "ad-top";
const SIDE_UNIT = "ad-side";
const CPM = 1.5;
const CONTROL_CPM = 2;
const AD_MARKUP = "<div>ad</div>";
const ADVERTISER_DOMAIN = "advertiser.example";
const USP_STRING = "1YNN";
/** A TCF consent string as a CMP gives it; Prebid passes it on without decoding it. */
const TCF_STRING = "CPXxRfAPXxRfAAfKABENB-CgAAAAAAAAAAYgAAAAAAAA";
const EXPLICIT_TTL = 60;
const CRID = "crid-1";
const OTHER_CURRENCY = "EUR";

/** Prebid's auction timeout; the stub answers at once, so it never runs out. */
const AUCTION_TIMEOUT_MS = 500;
/** If `bidsBackHandler` has not fired by now, the auction is stuck: fail with a message, not a test timeout. */
const AUCTION_GUARD_MS = 2000;
/** USP static consent resolves at once; the timeout only bounds the wait. */
const CONSENT_TIMEOUT_MS = 50;
const HTTP_SERVER_ERROR = 500;

/** Defaults the adapter puts on a bid when the server leaves the field out (doc «Response mapping»). */
const DEFAULT_TTL = 300;
const DEFAULT_CREATIVE_ID = "pokhvalenko-crid";
const DEFAULT_CURRENCY = "USD";

type Size = [number, number];

type AdUnit = {
	code: string;
	mediaTypes: { banner: { sizes: Size[] } };
	bids: { bidder: string; params?: Record<string, unknown> }[];
};

type PrebidBid = {
	bidder: string;
	adUnitCode: string;
	requestId: string;
	cpm: number;
	width: number;
	height: number;
	ad: string;
	ttl: number;
	creativeId: string;
	currency: string;
	netRevenue: boolean;
	meta: { advertiserDomains: string[] };
};

type ShippedPbjs = {
	que: { push: (fn: () => void) => void };
	setConfig: (config: Record<string, unknown>) => void;
	addAdUnits: (units: AdUnit[]) => void;
	requestBids: (request: {
		timeout: number;
		bidsBackHandler: (bids: Record<string, { bids: PrebidBid[] }>) => void;
	}) => void;
	getHighestCpmBids: () => PrebidBid[];
	onEvent: (event: string, handler: (payload: unknown) => void) => void;
};

function isPbjs(value: unknown): value is ShippedPbjs {
	if (!isRecord(value)) return false;
	// `que` is a plain array until Prebid has processed it, then an object with `push`
	const que: unknown = value.que;
	if (typeof que !== "object" || que === null) return false;
	return [
		Reflect.get(que, "push"),
		value.setConfig,
		value.addAdUnits,
		value.requestBids,
		value.getHighestCpmBids,
		value.onEvent,
	].every((fn) => typeof fn === "function");
}

/** One call the bundle made to `fetch`, as the server would see it. */
type SentRequest = {
	url: string;
	method: string;
	credentials: RequestCredentials;
	contentType: string | null;
	body: unknown;
};

/** What the stub server answers; throwing makes `fetch` reject (a network error). */
type Reply = (body: unknown) => Response;

/** The item the server returns for each bid it was sent: the fields the adapter reads. */
type ServerBid = Record<string, unknown>;

/** The requests of the current test; `afterEach` checks none went anywhere but the adapter's URL. */
let sent: SentRequest[] = [];

function sentBidIds(body: unknown): string[] {
	if (!isRecord(body) || !Array.isArray(body.bids)) return [];
	return body.bids.flatMap((bid: unknown) =>
		isRecord(bid) && typeof bid.bidId === "string" ? [bid.bidId] : [],
	);
}

/** A server that answers one item per bid it was sent, built by `item(bidId, index)`. */
function answerEach(item: (bidId: string, index: number) => ServerBid): Reply {
	return (body) => Response.json(sentBidIds(body).map(item));
}

/** A full server item: every field the adapter reads, in the doc's first spelling. */
function fullItem(bidId: string): ServerBid {
	return {
		bidId,
		cpm: CPM,
		w: MEDIUM_RECTANGLE[0],
		h: MEDIUM_RECTANGLE[1],
		adm: AD_MARKUP,
		adomain: [ADVERTISER_DOMAIN],
	};
}

/**
 * Loads the shipped bundle into this jsdom window as a fresh Prebid instance.
 * The stubs go in first: Prebid binds `window.fetch` while the bundle loads.
 */
function loadShippedPrebid(reply: Reply): ShippedPbjs {
	// Both globals, or the second load reuses the first one's webpack chunk list
	Reflect.deleteProperty(window, "pbjs");
	Reflect.deleteProperty(window, "pbjsChunk");
	const requests: SentRequest[] = [];
	sent = requests;
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const request =
				input instanceof Request ? input : new Request(input, init);
			const text = await request.text();
			const body: unknown = text ? JSON.parse(text) : null;
			requests.push({
				url: request.url,
				method: request.method,
				credentials: request.credentials,
				contentType: request.headers.get("content-type"),
				body,
			});
			return reply(body);
		}),
	);
	// jsdom has no `isSecureContext`; the adapter call in the bundle reads it
	vi.stubGlobal("isSecureContext", true);
	runInThisContext(readShippedPrebid(), { filename: BUNDLE_PATH });
	const pbjs: unknown = Reflect.get(window, "pbjs");
	if (!isPbjs(pbjs))
		throw new Error(`${BUNDLE_PATH} did not set up window.pbjs`);
	return pbjs;
}

type AuctionResult = {
	/** Our bidder's bids in `bidsBackHandler`, every ad unit. */
	bids: PrebidBid[];
	/** Our bidder's bids among `getHighestCpmBids()`. */
	winners: PrebidBid[];
	/** `auctionDebug` events of type ERROR: Prebid reports an adapter that threw this way. */
	errors: unknown[];
};

function runAuction(
	pbjs: ShippedPbjs,
	adUnits: AdUnit[],
	config: Record<string, unknown> = {},
): Promise<AuctionResult> {
	return new Promise((resolve, reject) => {
		const guard = setTimeout(
			() =>
				reject(new Error(`auction did not finish in ${AUCTION_GUARD_MS} ms`)),
			AUCTION_GUARD_MS,
		);
		const errors: unknown[] = [];
		function startAuction(): void {
			pbjs.onEvent("auctionDebug", (payload) => {
				if (isRecord(payload) && payload.type === "ERROR") errors.push(payload);
			});
			pbjs.setConfig(config);
			pbjs.addAdUnits(adUnits);
			pbjs.requestBids({
				timeout: AUCTION_TIMEOUT_MS,
				bidsBackHandler: (byUnit) => {
					clearTimeout(guard);
					const ours = (bid: PrebidBid) => bid.bidder === BIDDER;
					resolve({
						bids: Object.values(byUnit)
							.flatMap((unit) => unit.bids)
							.filter(ours),
						winners: pbjs.getHighestCpmBids().filter(ours),
						errors,
					});
				},
			});
		}
		pbjs.que.push(() => {
			// Prebid would swallow a throw here; reject so the test shows it, not the guard's timeout
			try {
				startAuction();
			} catch (error: unknown) {
				clearTimeout(guard);
				reject(error);
			}
		});
	});
}

function adUnit(
	bids: AdUnit["bids"],
	code = TOP_UNIT,
	sizes: Size[] = [MEDIUM_RECTANGLE],
): AdUnit {
	return { code, mediaTypes: { banner: { sizes } }, bids };
}

const validBid = (aid = AID) => ({ bidder: BIDDER, params: { aid } });

/** The only request of the auction: every test that expects one also proves the adapter is alive. */
function onlyRequest(): SentRequest {
	expect(sent, `one request per auction (${DOC} «How it works»)`).toHaveLength(
		1,
	);
	return sent[0];
}

function onlyBid(result: AuctionResult): PrebidBid {
	expect(result.bids, "one bid per server item").toHaveLength(1);
	return result.bids[0];
}

afterEach(() => {
	const calls = sent;
	// Clean up first, so a failed check below does not leave stubs for the next test
	sent = [];
	vi.unstubAllGlobals();
	vi.useRealTimers();
	localStorage.clear();
	Reflect.deleteProperty(window, "pbjs");
	Reflect.deleteProperty(window, "pbjsChunk");
	for (const request of calls) {
		expect(
			request.url,
			"the bundle called a URL other than the adapter's",
		).toBe(ENDPOINT);
	}
});

describe("pokhvalenko adapter in the shipped bundle: valid bids (isBidRequestValid)", () => {
	it("sends only the bid that has an aid", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [
			adUnit([
				validBid(),
				{ bidder: BIDDER, params: {} },
				{ bidder: BIDDER, params: { aid: 0 } },
				{ bidder: BIDDER },
			]),
		]);
		const { body } = onlyRequest();
		expect(
			isRecord(body) && body.bids,
			`bids without aid are left out (${DOC} «Params»)`,
		).toEqual([expect.objectContaining({ params: { aid: AID } })]);
	});
});

describe("pokhvalenko adapter in the shipped bundle: the request (buildRequests)", () => {
	it("posts JSON with credentials to the auction endpoint", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [adUnit([validBid()])]);
		const request = onlyRequest();
		expect(request.url).toBe(ENDPOINT);
		expect(request.method).toBe("POST");
		expect(request.contentType).toMatch(/^application\/json/);
		expect(request.credentials, "withCredentials").toBe("include");
	});

	it("sends the body the doc describes, with transaction ids when the page enables them", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [adUnit([validBid()])], { enableTIDs: true });
		const { body } = onlyRequest();
		expect(body, `request body ≠ ${DOC} «Request body»`).toEqual({
			auctionId: expect.any(String),
			referer: window.location.href,
			gdpr: null,
			usp: null,
			bids: [
				{
					bidId: expect.any(String),
					adUnitCode: TOP_UNIT,
					sizes: [MEDIUM_RECTANGLE],
					params: { aid: AID },
					transactionId: expect.stringMatching(/\S/),
				},
			],
		});
	});

	it("sends transactionId null when the page does not enable transaction ids", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [adUnit([validBid()])]);
		const { body } = onlyRequest();
		expect(isRecord(body) && body.bids).toEqual([
			expect.objectContaining({ transactionId: null }),
		]);
	});

	it("sends one request for bids from two ad units, with every size as given", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [
			adUnit([validBid()]),
			adUnit([validBid(OTHER_AID)], SIDE_UNIT, [MEDIUM_RECTANGLE, LEADERBOARD]),
		]);
		const { body } = onlyRequest();
		expect(isRecord(body) && body.bids).toEqual([
			expect.objectContaining({
				adUnitCode: TOP_UNIT,
				sizes: [MEDIUM_RECTANGLE],
				params: { aid: AID },
			}),
			expect.objectContaining({
				adUnitCode: SIDE_UNIT,
				sizes: [MEDIUM_RECTANGLE, LEADERBOARD],
				params: { aid: OTHER_AID },
			}),
		]);
	});

	it("passes the US privacy string on as usp", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [adUnit([validBid()])], {
			consentManagement: {
				usp: {
					cmpApi: "static",
					timeout: CONSENT_TIMEOUT_MS,
					consentData: { getUSPData: { uspString: USP_STRING } },
				},
			},
		});
		const { body } = onlyRequest();
		expect(
			isRecord(body) && body.usp,
			`consent is forwarded (${DOC} «Request body»)`,
		).toBe(USP_STRING);
	});

	it("passes the TCF consent on as gdpr", async () => {
		const pbjs = loadShippedPrebid(() => Response.json([]));
		await runAuction(pbjs, [adUnit([validBid()])], {
			consentManagement: {
				gdpr: {
					cmpApi: "static",
					timeout: CONSENT_TIMEOUT_MS,
					consentData: {
						getTCData: { tcString: TCF_STRING, gdprApplies: true },
					},
				},
			},
		});
		const { body } = onlyRequest();
		expect(
			isRecord(body) && body.gdpr,
			`consent is forwarded (${DOC} «Request body»)`,
		).toMatchObject({ gdprApplies: true, consentString: TCF_STRING });
	});
});

describe("pokhvalenko adapter in the shipped bundle: the response (interpretResponse)", () => {
	it("turns each server item into a bid, with the doc's defaults for missing fields", async () => {
		const pbjs = loadShippedPrebid(answerEach(fullItem));
		const result = await runAuction(pbjs, [adUnit([validBid()])]);
		const [sentBidId] = sentBidIds(onlyRequest().body);
		expect(onlyBid(result), `bid ≠ ${DOC} «Response mapping»`).toMatchObject({
			requestId: sentBidId,
			adUnitCode: TOP_UNIT,
			cpm: CPM,
			width: MEDIUM_RECTANGLE[0],
			height: MEDIUM_RECTANGLE[1],
			ad: AD_MARKUP,
			ttl: DEFAULT_TTL,
			creativeId: DEFAULT_CREATIVE_ID,
			currency: DEFAULT_CURRENCY,
			netRevenue: true,
			meta: { advertiserDomains: [ADVERTISER_DOMAIN] },
		});
		expect(result.errors).toEqual([]);
	});

	// One row per field, so a break in one spelling shows on its own
	it.each<{
		field: string;
		item: (bidId: string) => ServerBid;
		expected: Partial<PrebidBid>;
	}>([
		{
			field: "requestId instead of bidId",
			item: (bidId) => ({
				...fullItem(bidId),
				bidId: undefined,
				requestId: bidId,
			}),
			// The shared `requestId: sentBidId` match below is the check
			expected: {},
		},
		{
			field: "width / height instead of w / h",
			item: (bidId) => ({
				...fullItem(bidId),
				w: undefined,
				h: undefined,
				width: LEADERBOARD[0],
				height: LEADERBOARD[1],
			}),
			expected: { width: LEADERBOARD[0], height: LEADERBOARD[1] },
		},
		{
			field: "ad instead of adm",
			item: (bidId) => ({ ...fullItem(bidId), adm: undefined, ad: AD_MARKUP }),
			expected: { ad: AD_MARKUP },
		},
		{
			field: "an explicit ttl",
			item: (bidId) => ({ ...fullItem(bidId), ttl: EXPLICIT_TTL }),
			expected: { ttl: EXPLICIT_TTL },
		},
		{
			field: "crid",
			item: (bidId) => ({ ...fullItem(bidId), crid: CRID }),
			expected: { creativeId: CRID },
		},
		{
			field: "creativeId instead of crid",
			item: (bidId) => ({ ...fullItem(bidId), creativeId: CRID }),
			expected: { creativeId: CRID },
		},
		{
			field: "an explicit cur (no currency module: passed through)",
			item: (bidId) => ({ ...fullItem(bidId), cur: OTHER_CURRENCY }),
			expected: { currency: OTHER_CURRENCY },
		},
		{
			field: "no adomain",
			item: (bidId) => ({ ...fullItem(bidId), adomain: undefined }),
			expected: { meta: { advertiserDomains: [] } },
		},
	])("reads $field", async ({ item, expected }) => {
		const pbjs = loadShippedPrebid(answerEach(item));
		// Two sizes: with one, Prebid core fills a missing width / height from the ad unit itself
		const result = await runAuction(pbjs, [
			adUnit([validBid()], TOP_UNIT, [MEDIUM_RECTANGLE, LEADERBOARD]),
		]);
		const [sentBidId] = sentBidIds(onlyRequest().body);
		expect(onlyBid(result), `bid ≠ ${DOC} «Response mapping»`).toMatchObject({
			requestId: sentBidId,
			...expected,
		});
	});

	it("gives an item without cpm a cpm of 0, which never wins", async () => {
		const pbjs = loadShippedPrebid(
			answerEach((bidId, index) =>
				index === 0
					? { ...fullItem(bidId), cpm: CONTROL_CPM }
					: { ...fullItem(bidId), cpm: undefined },
			),
		);
		const result = await runAuction(pbjs, [
			adUnit([validBid()]),
			adUnit([validBid(OTHER_AID)], SIDE_UNIT),
		]);
		expect(result.bids.map((bid) => [bid.adUnitCode, bid.cpm])).toEqual([
			[TOP_UNIT, CONTROL_CPM],
			[SIDE_UNIT, 0],
		]);
		expect(
			result.winners.map((bid) => bid.adUnitCode),
			`a cpm of 0 never wins (${DOC} «Response mapping»)`,
		).toEqual([TOP_UNIT]);
	});

	// A failed call never reaches interpretResponse: Prebid core reports it as an ERROR itself (how
	// many is core's business). A body the adapter reads must give no ERROR: one means the adapter threw.
	it.each<{ answer: string; reply: Reply; failedCall: boolean }>([
		{
			answer: "a JSON object, not an array",
			reply: () => Response.json({}),
			failedCall: false,
		},
		{
			answer: "an empty array",
			reply: () => Response.json([]),
			failedCall: false,
		},
		{
			answer: `HTTP ${HTTP_SERVER_ERROR}`,
			reply: () => new Response("", { status: HTTP_SERVER_ERROR }),
			failedCall: true,
		},
		{
			answer: "a network error",
			reply: () => {
				throw new TypeError("Failed to fetch");
			},
			failedCall: true,
		},
	])(
		"gives no bids when the server answers $answer",
		async ({ reply, failedCall }) => {
			const pbjs = loadShippedPrebid(reply);
			const result = await runAuction(pbjs, [adUnit([validBid()])]);
			onlyRequest();
			expect(result.bids).toEqual([]);
			if (failedCall) {
				expect(
					result.errors.length,
					"Prebid core reports the failed call",
				).toBeGreaterThan(0);
			} else {
				expect(
					result.errors,
					"the adapter threw while reading the response",
				).toEqual([]);
			}
		},
	);
});
