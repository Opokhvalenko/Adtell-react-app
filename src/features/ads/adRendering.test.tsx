import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchDirectSold } from "../../../modules/ownAdServer.js";
import {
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

	it("puts the markup into srcdoc instead of writing into the page's origin", () => {
		const frame = createAdFrame({ ad: MARKUP }, 300, 250);
		expect(frame.srcdoc).toContain(MARKUP);
	});

	it("keeps the frame and its document on one color scheme, so no white canvas shows", () => {
		const frame = createAdFrame({ ad: MARKUP }, 300, 250);
		// The bidder's own nested frames declare no scheme (= light), so the chain is light
		expect(frame.style.colorScheme).toBe("light");
		expect(frame.srcdoc).toContain(
			'<meta name="color-scheme" content="light">',
		);
		expect(frame.srcdoc).toContain("background:transparent");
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
		expect(frame.srcdoc).toBe("");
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
		expect(frame.srcdoc).toBe("");
	});

	it("prefers markup in srcdoc over an ad URL when a bid has both", () => {
		const frame = createAdFrame(
			{ ad: MARKUP, adUrl: "javascript:alert(1)" },
			300,
			250,
		);
		expect(frame.srcdoc).toContain(MARKUP);
		expect(frame.hasAttribute("src")).toBe(false);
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
		document.body.innerHTML = `<div id="${SLOT}"></div>`;
	});
	afterEach(() => {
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
		expect(frame?.srcdoc).toContain("<b>ad</b>");
		expect(frame?.hasAttribute("src")).toBe(false);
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
