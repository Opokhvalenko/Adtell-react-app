import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	creativeIn,
	playAdFrames,
	stubSyncAdFrameChannel,
} from "@/test/adFrame";
import {
	fetchDirectSold,
	REQUEST_TIMEOUT_MS,
} from "../../../modules/ownAdServer.js";
import {
	AD_DOC_HEAD,
	AD_FRAME_RENDER_TIMEOUT_MS,
	AD_FRAME_SRC,
	AD_SANDBOX,
	createAdFrame,
	finishWithoutWinner,
	httpsAdUrl,
	isHttpsUrl,
	isRenderableBid,
	OWN_AD_SERVER,
	pickWinner,
	slotsWithoutWinner,
	topBannerSizes,
} from "../../../modules/prebid.auction.js";
import { renderSafeHtml } from "../news/renderSafeHtml";
import {
	type DelayedAnswer,
	delayedFetch,
	FAST_ANSWER_MS,
	ownLineItem,
	SLOW_ANSWER_MS,
} from "./adsTestUtils";

const MARKUP = "<script>parent.document.title='pwned'</script><b>ad</b>";

describe("createAdFrame (third-party bid markup)", () => {
	it("names the frame for screen readers", () => {
		expect(createAdFrame({ ad: MARKUP }, 300, 250).title).toBe("Advertisement");
	});

	it("isolates the markup in a sandbox without same-origin access", () => {
		const frame = createAdFrame({ ad: MARKUP }, 300, 250);
		const sandbox = frame.getAttribute("sandbox") ?? "";
		expect(sandbox).toContain("allow-scripts");
		expect(sandbox).not.toContain("allow-same-origin");
	});

	it("loads markup into our own ad frame page, never srcdoc (which inherits the page CSP)", () => {
		const frame = createAdFrame({ ad: MARKUP }, 300, 250);
		expect(frame.getAttribute("src")).toBe(AD_FRAME_SRC);
		expect(frame.hasAttribute("srcdoc")).toBe(false);
	});

	it("keeps the frame and its document on one color scheme, so no white canvas shows", () => {
		const frame = createAdFrame({ ad: MARKUP }, 300, 250);
		// The bidder's own nested frames declare no scheme (= light), so the chain is light
		expect(frame.style.colorScheme).toBe("light");
		// The head travels with the creative: the frame writes both in one go
		expect(AD_DOC_HEAD).toContain('<meta name="color-scheme" content="light">');
		expect(AD_DOC_HEAD).toContain("background:transparent");
		expect(frame.style.background).toBe("transparent");
	});

	it("is exactly the creative's size, not stretched to its slot", () => {
		const frame = createAdFrame({ ad: MARKUP }, 728, 90);
		expect(frame.style.width).toBe("728px");
		expect(frame.style.height).toBe("90px");
	});

	it("loads an ad URL in the same sandbox", () => {
		const frame = createAdFrame(
			{ adUrl: "https://ads.example.test/creative" },
			728,
			90,
		);
		expect(frame.src).toBe("https://ads.example.test/creative");
		expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
	});

	it("lets a click open the advertiser in a new tab, never move this tab", () => {
		const frame = createAdFrame({ ad: MARKUP }, 300, 250);
		expect(frame.getAttribute("sandbox")?.split(" ").sort()).toEqual([
			"allow-popups",
			"allow-popups-to-escape-sandbox",
			"allow-scripts",
		]);
		expect(AD_SANDBOX).not.toMatch(/allow-top-navigation/);
	});

	it.each([
		"javascript:alert(1)",
		"http://ads.example.test/creative",
		"data:text/html,<script>alert(1)</script>",
	])("never loads a non-https ad URL: %s", (adUrl) => {
		const frame = createAdFrame({ adUrl }, 300, 250);
		expect(frame.hasAttribute("src")).toBe(false);
		expect(frame.hasAttribute("srcdoc")).toBe(false);
	});

	it("loads the checked, normalised address, not the raw string", () => {
		const frame = createAdFrame(
			{ adUrl: " https://ads.example.test/c " },
			1,
			1,
		);
		expect(frame.getAttribute("src")).toBe("https://ads.example.test/c");
	});

	it("blank markup falls through to the https ad URL", () => {
		const frame = createAdFrame(
			{ ad: "   ", adUrl: "https://ads.example.test/c" },
			300,
			250,
		);
		expect(frame.getAttribute("src")).toBe("https://ads.example.test/c");
		expect(frame.hasAttribute("srcdoc")).toBe(false);
	});

	it("prefers markup over an ad URL when a bid has both", () => {
		const frame = createAdFrame(
			{ ad: MARKUP, adUrl: "https://ads.example.test/c" },
			300,
			250,
		);
		expect(frame.getAttribute("src")).toBe(AD_FRAME_SRC);
	});
});

describe("isHttpsUrl (bid adUrl)", () => {
	it.each([
		["https://ads.example.test/c", true],
		["HTTPS://ADS.EXAMPLE.TEST/c", true],
		["https://реклама.example/c", true],
		[`https://ads.example.test/${"a".repeat(2048)}`, true],
		["http://ads.example.test/c", false],
		["javascript:alert(1)", false],
		["data:text/html,<b>x</b>", false],
		["blob:https://ads.example.test/0d1f", false],
		["/creative.html", false],
		["//ads.example.test/c", false],
		["", false],
		["   ", false],
		[undefined, false],
		[null, false],
		[42, false],
	])("%s → %s", (value, expected) => {
		expect(isHttpsUrl(value)).toBe(expected);
	});

	it("returns the parsed address for https and null otherwise", () => {
		expect(httpsAdUrl("HTTPS://Ads.Example.Test/c")).toBe(
			"https://ads.example.test/c",
		);
		expect(httpsAdUrl("javascript:alert(1)")).toBeNull();
	});
});

describe("isRenderableBid (which bids may win a slot)", () => {
	it.each([
		[{ ad: "<b>x</b>" }, true],
		[{ adUrl: "https://ads.example.test/c" }, true],
		[{ ad: "<b>x</b>", adUrl: "javascript:alert(1)" }, true],
		[{ adUrl: "http://ads.example.test/c" }, false],
		[{ adUrl: "javascript:alert(1)" }, false],
		[{ ad: "" }, false],
		[{ ad: "   " }, false],
		[{ ad: "   ", adUrl: "https://ads.example.test/c" }, true],
		[{ ad: { html: "<b>x</b>" } }, false],
		[{}, false],
		[null, false],
	])("%o → %s", (bid, expected) => {
		expect(isRenderableBid(bid)).toBe(expected);
	});
});

describe("a late Adtelligent bid reaching the slot", () => {
	const SLOT = "ad-safety-slot";
	const ads = window as unknown as {
		pbjs?: { getBidResponsesForAdUnitCode: (code: string) => unknown };
		__ads: { renderedByAdId: Set<string> };
	};
	const withBids = (...bids: Record<string, unknown>[]) => {
		ads.pbjs = {
			getBidResponsesForAdUnitCode: () => ({
				bids: bids.map((bid) => ({
					bidderCode: "adtelligent",
					adUnitCode: SLOT,
					width: 300,
					height: 250,
					...bid,
				})),
			}),
		};
	};
	beforeEach(() => {
		stubSyncAdFrameChannel();
		document.body.innerHTML = `<div id="${SLOT}"></div>`;
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		delete ads.pbjs;
		ads.__ads.renderedByAdId.clear();
		document.body.innerHTML = "";
	});
	const slot = () => document.getElementById(SLOT) as HTMLElement;

	it("a javascript: ad URL never becomes a frame; the slot shows the empty bar", () => {
		withBids({ adUrl: "javascript:alert(1)" });
		finishWithoutWinner([SLOT]);
		expect(slot().querySelector("iframe")).toBeNull();
		expect(slot().querySelector("[data-ad-fallback]")).not.toBeNull();
	});

	it("an https ad URL is loaded in the sandboxed frame", () => {
		withBids({ adUrl: "https://ads.example.test/c" });
		finishWithoutWinner([SLOT]);
		expect(slot().querySelector("iframe")?.getAttribute("src")).toBe(
			"https://ads.example.test/c",
		);
	});

	it("an unrenderable bid listed first does not take the slot from a renderable one", () => {
		withBids(
			{ adUrl: "javascript:alert(1)" },
			{ adUrl: "https://ads.example.test/ok" },
		);
		finishWithoutWinner([SLOT]);
		expect(slot().querySelector("iframe")?.getAttribute("src")).toBe(
			"https://ads.example.test/ok",
		);
	});

	it("markup with a bad ad URL renders the markup, never the URL", () => {
		withBids({ ad: "<b>ad</b>", adUrl: "javascript:alert(1)" });
		finishWithoutWinner([SLOT]);
		const frame = slot().querySelector("iframe");
		expect(frame?.getAttribute("src")).toBe(AD_FRAME_SRC);
		playAdFrames();
		expect(creativeIn(frame ?? null)).toContain("<b>ad</b>");
		expect(creativeIn(frame ?? null)).not.toContain("javascript:");
	});

	it("blank markup with no usable URL ends as the empty bar, not a blank frame", () => {
		withBids({ ad: " \n\t " });
		finishWithoutWinner([SLOT]);
		expect(slot().querySelector("iframe")).toBeNull();
		expect(slot().querySelector("[data-ad-fallback]")).not.toBeNull();
	});

	it("a creative already on the page is not shown in a second slot", () => {
		ads.__ads.renderedByAdId.add("shown-1");
		withBids({ adId: "shown-1", ad: "<b>ad</b>" });
		finishWithoutWinner([SLOT]);
		expect(slot().querySelector("iframe")).toBeNull();
		expect(slot().querySelector("[data-ad-fallback]")).not.toBeNull();
	});
});

describe("a markup creative in the ad frame (async render)", () => {
	const SLOT = "ad-frame-slot";
	const OTHER = "ad-frame-other";
	const ads = window as unknown as {
		pbjs?: { getBidResponsesForAdUnitCode: (code: string) => unknown };
		__ads: { renderedByAdId: Set<string>; rendered: Record<string, boolean> };
		__analytics?: { bidWon: ReturnType<typeof vi.fn> };
	};
	let bidWon: ReturnType<typeof vi.fn>;
	/** Every slot code gets one Adtelligent markup bid with this adId. */
	const withMarkupBid = (adId: string) => {
		ads.pbjs = {
			getBidResponsesForAdUnitCode: (code: string) => ({
				bids: [
					{
						bidderCode: "adtelligent",
						adUnitCode: code,
						adId,
						width: 300,
						height: 250,
						cpm: 1,
						ad: `<b>${adId}</b>`,
					},
				],
			}),
		};
	};
	const slot = (id = SLOT) => document.getElementById(id) as HTMLElement;
	const frameIn = (id = SLOT) => slot(id).querySelector("iframe");

	beforeEach(() => {
		vi.useFakeTimers();
		stubSyncAdFrameChannel();
		bidWon = vi.fn();
		ads.__analytics = { bidWon };
		document.body.innerHTML = `<div id="${SLOT}"></div><div id="${OTHER}"></div>`;
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		delete ads.pbjs;
		delete ads.__analytics;
		ads.__ads.renderedByAdId.clear();
		document.body.innerHTML = "";
	});

	it("claims the creative at once, but counts the win only when the frame says it rendered", () => {
		withMarkupBid("m-1");
		finishWithoutWinner([SLOT]);

		expect(ads.__ads.renderedByAdId.has("m-1")).toBe(true);
		expect(ads.__ads.rendered[SLOT]).toBe(false);
		expect(bidWon).not.toHaveBeenCalled();

		const { received } = playAdFrames();
		expect(received).toEqual([`${AD_DOC_HEAD}<b>m-1</b>`]);
		expect(ads.__ads.rendered[SLOT]).toBe(true);
		expect(bidWon).toHaveBeenCalledTimes(1);
	});

	it("sends the creative once, although writing it fires `load` a second time", () => {
		withMarkupBid("m-2");
		finishWithoutWinner([SLOT]);
		const frame = frameIn();
		const postMessage = vi.fn();
		Object.defineProperty(frame, "contentWindow", { value: { postMessage } });

		frame?.dispatchEvent(new Event("load"));
		frame?.dispatchEvent(new Event("load"));

		expect(postMessage).toHaveBeenCalledTimes(1);
		// Only a port goes out with "*" (the frame's origin is opaque); the creative is not in it
		expect(postMessage.mock.calls[0][0]).not.toContain("<b>m-2</b>");
		expect(postMessage.mock.calls[0][1]).toBe("*");
		expect(postMessage.mock.calls[0][2]).toHaveLength(1);
	});

	it("a frame that never answers ends as the empty bar, without a win, and frees the creative", () => {
		withMarkupBid("m-3");
		finishWithoutWinner([SLOT]);
		playAdFrames("silent");

		vi.advanceTimersByTime(AD_FRAME_RENDER_TIMEOUT_MS - 1);
		expect(frameIn()).not.toBeNull();

		vi.advanceTimersByTime(1);
		expect(frameIn()).toBeNull();
		expect(slot().querySelector("[data-ad-fallback]")).not.toBeNull();
		expect(bidWon).not.toHaveBeenCalled();
		expect(ads.__ads.rendered[SLOT]).toBe(false);
		expect(ads.__ads.renderedByAdId.has("m-3")).toBe(false);
	});

	it("two slots in one pass never show the same creative while its frame still loads", () => {
		withMarkupBid("same");
		finishWithoutWinner([SLOT, OTHER]);

		expect(frameIn(SLOT)).not.toBeNull();
		expect(frameIn(OTHER)).toBeNull();
		expect(slot(OTHER).querySelector("[data-ad-fallback]")).not.toBeNull();
	});

	it("a replaced frame's late answer counts nothing for the new ad", () => {
		withMarkupBid("old");
		finishWithoutWinner([SLOT]);
		const { answerLater } = playAdFrames("held");

		withMarkupBid("new");
		finishWithoutWinner([SLOT]);
		const fresh = frameIn();

		for (const answer of answerLater) answer();
		expect(bidWon).not.toHaveBeenCalled();
		expect(ads.__ads.rendered[SLOT]).toBe(false);

		playAdFrames();
		expect(bidWon).toHaveBeenCalledTimes(1);
		expect(creativeIn(fresh)).toContain("<b>new</b>");
	});

	it("a frame replaced before it ever loaded changes nothing on the new ad", () => {
		withMarkupBid("old");
		finishWithoutWinner([SLOT]);
		// No load for the old frame: the new render replaces it at once
		withMarkupBid("new");
		finishWithoutWinner([SLOT]);
		const fresh = frameIn();
		playAdFrames();

		vi.advanceTimersByTime(AD_FRAME_RENDER_TIMEOUT_MS + 1);
		expect(frameIn()).toBe(fresh);
		expect(bidWon).toHaveBeenCalledTimes(1);
	});

	it("a current frame that answers after a new auction reset the flags counts once", () => {
		withMarkupBid("m-4");
		finishWithoutWinner([SLOT]);
		const { answerLater } = playAdFrames("held");
		// What resetRenderFlags does when the next auction starts
		ads.__ads.rendered[SLOT] = false;

		for (const answer of answerLater) answer();
		for (const answer of answerLater) answer();
		expect(ads.__ads.rendered[SLOT]).toBe(true);
		expect(bidWon).toHaveBeenCalledTimes(1);
	});

	it("a replaced frame's timeout does not wipe the new ad", () => {
		withMarkupBid("old");
		finishWithoutWinner([SLOT]);
		playAdFrames("silent");
		vi.advanceTimersByTime(AD_FRAME_RENDER_TIMEOUT_MS / 2);

		withMarkupBid("new");
		finishWithoutWinner([SLOT]);
		const fresh = frameIn();
		playAdFrames();

		// Past the old frame's deadline
		vi.advanceTimersByTime(AD_FRAME_RENDER_TIMEOUT_MS / 2 + 1);
		expect(frameIn()).toBe(fresh);
		expect(slot().querySelector("[data-ad-fallback]")).toBeNull();
		expect(bidWon).toHaveBeenCalledTimes(1);
	});
});

describe("own ad server (direct-sold line items)", () => {
	const mockFetch = vi.fn();
	beforeEach(() => {
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	const response = (status: number, body?: unknown) =>
		Promise.resolve({
			ok: status < 400,
			status,
			json: () => Promise.resolve(body),
		});

	it("asks the existing /api/bid on the site's own origin with only the accepted parameters", async () => {
		mockFetch.mockReturnValueOnce(response(204));
		await fetchDirectSold("slot-1", [300, 250]);
		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe("/api/bid?size=300x250&type=banner");
		expect(init.credentials).toBe("same-origin");
	});

	it("no line item for the size (204) → no direct-sold ad", async () => {
		mockFetch.mockReturnValueOnce(response(204));
		expect(await fetchDirectSold("slot-1", [300, 250])).toBeNull();
	});

	it("a line item becomes a renderable winner for the slot", async () => {
		mockFetch.mockReturnValueOnce(
			response(200, {
				lineItemId: "li-1",
				cpm: 9,
				w: 300,
				h: 250,
				adm: "<b>own</b>",
			}),
		);
		expect(await fetchDirectSold("slot-1", [300, 250])).toMatchObject({
			adUnitCode: "slot-1",
			bidderCode: OWN_AD_SERVER,
			ad: "<b>own</b>",
			creativeId: "li-1",
		});
	});

	it("an ad server failure never breaks the auction", async () => {
		mockFetch.mockRejectedValueOnce(new Error("offline"));
		expect(await fetchDirectSold("slot-1", [300, 250])).toBeNull();
	});
});

/** 1 ms before the `/api/bid` limit. */
const JUST_UNDER_LIMIT_MS = REQUEST_TIMEOUT_MS - 1;

describe("own ad server answering slowly (AFE-R77)", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("a line item that comes after 1.5 s still becomes the slot's winner", async () => {
		vi.stubGlobal(
			"fetch",
			delayedFetch({
				status: 200,
				body: ownLineItem(),
				headersMs: SLOW_ANSWER_MS,
			}),
		);
		const answer = fetchDirectSold("slot-1", [300, 250]);
		await vi.advanceTimersByTimeAsync(SLOW_ANSWER_MS);

		expect(await answer).toMatchObject({
			adUnitCode: "slot-1",
			bidderCode: OWN_AD_SERVER,
			creativeId: "li-1",
		});
	});

	/** Starts a lookup on a delayed server; `settled()` says whether it has answered yet. */
	function lookUp(answer: DelayedAnswer) {
		const fetch = delayedFetch(answer);
		vi.stubGlobal("fetch", fetch);
		let done = false;
		const result = fetchDirectSold("slot-1", [300, 250]).finally(() => {
			done = true;
		});
		const signal = () => fetch.mock.calls[0][1]?.signal;
		return { result, settled: () => done, signal };
	}

	it("waits until 1 ms before the limit, and gives up exactly at it", async () => {
		const call = lookUp({
			status: 200,
			body: ownLineItem(),
			headersMs: REQUEST_TIMEOUT_MS + SLOW_ANSWER_MS,
		});
		await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
		expect(call.settled()).toBe(false);
		expect(call.signal()?.aborted).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(call.signal()?.aborted).toBe(true);
		expect(await call.result).toBeNull();
	});

	it.each<[string, Omit<DelayedAnswer, "headersMs">, number]>([
		[
			"204 (no line item) just under the limit",
			{ status: 204 },
			JUST_UNDER_LIMIT_MS,
		],
		["200 without adm", { status: 200, body: { w: 300 } }, SLOW_ANSWER_MS],
		[
			"200 with a body that is not an object",
			{ status: 200, body: "oops" },
			SLOW_ANSWER_MS,
		],
		["503", { status: 503 }, SLOW_ANSWER_MS],
	])(
		"a slow %s gives no winner as soon as it comes, not at the limit",
		async (_name, answer, ms) => {
			const call = lookUp({ ...answer, headersMs: ms });
			await vi.advanceTimersByTimeAsync(ms);
			expect(call.settled()).toBe(true);
			expect(await call.result).toBeNull();
			expect(call.signal()?.aborted).toBe(false);
		},
	);

	it("a network error gives no winner at once, with no wait", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
		);
		let done = false;
		const result = fetchDirectSold("slot-1", [300, 250]).finally(() => {
			done = true;
		});
		await vi.advanceTimersByTimeAsync(0);
		expect(done).toBe(true);
		expect(await result).toBeNull();
	});

	it("headers in time but a body slower than the limit: aborted, no winner", async () => {
		const call = lookUp({
			status: 200,
			body: ownLineItem(),
			headersMs: FAST_ANSWER_MS,
			bodyMs: REQUEST_TIMEOUT_MS,
		});
		await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
		expect(call.signal()?.aborted).toBe(true);
		expect(await call.result).toBeNull();
	});

	it("a fast line item is the winner as soon as it comes", async () => {
		const call = lookUp({
			status: 200,
			body: ownLineItem(),
			headersMs: FAST_ANSWER_MS,
		});
		await vi.advanceTimersByTimeAsync(FAST_ANSWER_MS);
		expect(call.settled()).toBe(true);
		expect(await call.result).toMatchObject({ creativeId: "li-1" });
	});
});

describe("winner selection", () => {
	it("a direct-sold line item wins over programmatic bids, even with a lower CPM", () => {
		const bids = [
			{ bidderCode: "adtelligent", cpm: 2.7 },
			{ bidderCode: "bidmatic_local", cpm: 3.1 },
			{ bidderCode: OWN_AD_SERVER, cpm: 1.2 },
		];
		expect(pickWinner(bids, "bidmatic_local")?.bidderCode).toBe(OWN_AD_SERVER);
	});

	it("without it: the slot's preferred bidder, then Adtelligent, then the best CPM", () => {
		const bids = [
			{ bidderCode: "adtelligent", cpm: 2.7 },
			{ bidderCode: "bidmatic_local", cpm: 3.1 },
		];
		expect(pickWinner(bids, "bidmatic_local")?.bidderCode).toBe(
			"bidmatic_local",
		);
		expect(pickWinner(bids, null)?.bidderCode).toBe("adtelligent");
		expect(
			pickWinner(
				[
					{ bidderCode: "x", cpm: 1 },
					{ bidderCode: "y", cpm: 2 },
				],
				null,
			)?.bidderCode,
		).toBe("y");
	});
});

describe("slotsWithoutWinner", () => {
	it("a direct-sold ad in one slot leaves the other slots waiting for late bids", () => {
		const winners = [{ adUnitCode: "ad-mobile", bidderCode: OWN_AD_SERVER }];
		expect(slotsWithoutWinner(["ad-top", "ad-mobile"], winners)).toEqual([
			"ad-top",
		]);
	});
	it("nothing is pending once every slot has a winner", () => {
		const winners = [{ adUnitCode: "a" }, { adUnitCode: "b" }];
		expect(slotsWithoutWinner(["a", "b"], winners)).toEqual([]);
	});
});

describe("renderSafeHtml (article body)", () => {
	const html = (markup: string) =>
		render(<div>{renderSafeHtml(markup)}</div>).container.innerHTML;

	it("drops scripts and event handlers", () => {
		const out = html('<p onclick="alert(1)">text</p><script>alert(1)</script>');
		expect(out).toContain("text");
		expect(out).not.toMatch(/script|onclick/);
	});

	it("drops javascript: links but keeps http(s) links", () => {
		expect(html('<a href="javascript:alert(1)">x</a>')).not.toContain(
			"javascript",
		);
		expect(html('<a href="https://news.test/">x</a>')).toContain(
			'href="https://news.test/"',
		);
	});

	it("keeps only https images", () => {
		expect(html('<img src="http://tracker.test/p.gif">')).not.toContain("<img");
		expect(html('<img src="https://cdn.test/p.png">')).toContain(
			'src="https://cdn.test/p.png"',
		);
	});

	describe("relative addresses", () => {
		const article = "https://news.test/story/1";
		const withBase = (markup: string) =>
			render(<div>{renderSafeHtml(markup, article)}</div>).container.innerHTML;

		it("resolve against the article, not this app", () => {
			expect(withBase('<a href="/about">x</a>')).toContain(
				'href="https://news.test/about"',
			);
			expect(withBase('<img src="pics/p.png">')).toContain(
				'src="https://news.test/story/pics/p.png"',
			);
		});

		it("are dropped when the article URL is unknown", () => {
			expect(html('<a href="/about">x</a>')).not.toContain("href");
			expect(html('<img src="/p.png">')).not.toContain("<img");
		});

		it("never turn another scheme into a link", () => {
			expect(withBase('<a href="javascript:alert(1)">x</a>')).not.toContain(
				"href",
			);
			expect(withBase('<img src="data:image/png;base64,AAAA">')).not.toContain(
				"<img",
			);
		});

		it("drop an image that resolves to http (article served over http)", () => {
			const out = render(
				<div>{renderSafeHtml('<img src="p.png">', "http://news.test/")}</div>,
			).container.innerHTML;
			expect(out).not.toContain("<img");
		});
	});
});

describe("topBannerSizes", () => {
	it.each([
		[375, [[320, 50]]],
		[800, [[728, 90]]],
		[1280, [[970, 90]]],
		[200, [[320, 50]]],
	])("asks a %i px screen for one size", (width, sizes) => {
		expect(topBannerSizes(width)).toEqual(sizes);
	});
});
