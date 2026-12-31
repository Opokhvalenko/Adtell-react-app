import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
	HOUSE_TOP_SLOT_ID,
	INLINE_SLOT_ID,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";
import { fakePbjs, loadModule, mountSlot, SHORT_MS } from "./adsTestUtils";
import { OWN_AD_SERVER_BIDDER } from "./auctionNames";
import { describeEvent } from "./describeEvent";

const say = (type: string, payload?: unknown) =>
	describeEvent({ ts: 1, type, payload });

const bid = { bidder: "adtelligent", cpm: 5, currency: "USD" };

describe("describeEvent", () => {
	it.each([
		[
			"hb:bidResponse",
			{ ...bid, adUnitCode: TOP_SLOT_ID },
			"Adtelligent bid 5.00 USD for the banner",
		],
		[
			"hb:bidResponse",
			{ bidderCode: "bidmatic", cpm: 0.131, adUnitCode: RIGHT_SLOT_ID },
			"Bidmatic bid 0.13 USD for the 300×250 box",
		],
		[
			"hb:bidWon",
			{
				bidder: OWN_AD_SERVER_BIDDER,
				cpm: 2.4,
				currency: "EUR",
				adUnitCode: HOUSE_TOP_SLOT_ID,
			},
			"An AdTell ad won the top house ad with 2.40 EUR",
		],
		[
			"hb:noBid",
			{ bidder: "bidmatic", adUnitCode: INLINE_SLOT_ID },
			"Bidmatic did not bid for the in-feed box",
		],
		[
			"hb:bidTimeout",
			[bid, { bidder: "bidmatic" }, bid],
			"Adtelligent and Bidmatic did not answer in time",
		],
		[
			"hb:bidRequested",
			{ bidderCode: "bidmatic" },
			"Bidmatic was asked for a bid",
		],
		["hb:bidderDone", { bidderCode: "bidmatic" }, "Bidmatic finished"],
		[
			"hb:bidderError",
			{ bidderRequest: { bidderCode: "bidmatic" } },
			"Bidmatic: the request failed",
		],
		[
			"hb:directSold:shown",
			{ adUnitCodes: [TOP_SLOT_ID, RIGHT_SLOT_ID] },
			"An AdTell ad was put in the banner and the 300×250 box",
		],
		[
			"hb:bidsBackHandler",
			{
				adUnitCodes: [TOP_SLOT_ID, RIGHT_SLOT_ID],
				winners: [{ adUnitCode: TOP_SLOT_ID }],
			},
			"Winner chosen for the banner",
		],
		[
			"hb:bidsBackHandler:late",
			{ winners: [{ adUnitCode: RIGHT_SLOT_ID }] },
			"Late winner chosen for the 300×250 box",
		],
		[
			"hb:bidsBackHandler:none",
			{ adUnitCodes: [RIGHT_SLOT_ID] },
			"No ad for the 300×250 box",
		],
		[
			"hb:adRenderFailed",
			{ bid: { adUnitCode: TOP_SLOT_ID } },
			"Ad failed to show in the banner",
		],
		["hb:auctionError", { message: "x" }, "An error in the auction"],
		["hb:auctionInit", { adUnits: [] }, "Auction started"],
		["auctionEnd", undefined, "Auction ended"],
	])("%s: words for people", (type, payload, line) => {
		expect(say(type, payload)).toBe(line);
	});

	it.each([
		"hb:brandNew",
		"gam:slotRenderEnded",
		"constructor",
		"hb:__proto__",
	])("an event without its own words shows its name: %s", (type) => {
		expect(say(type, bid)).toBe(type);
	});

	it.each([
		["nothing", undefined],
		["null", null],
		["a text", "oops"],
		["a list", [null, 1]],
		["wrong fields", { bidder: 1, cpm: "x", adUnitCode: {}, bid: 3 }],
		["empty texts", { bidder: " ", cpm: Number.NaN, adUnitCode: "" }],
	])("a broken payload (%s) still gives a line", (_, payload) => {
		expect(say("hb:bidResponse", payload)).toBe(
			"A bidder bid without a price for a slot",
		);
		expect(say("hb:bidWon", payload)).toBe("A bidder won a slot");
		for (const type of [
			"hb:bidTimeout",
			"hb:bidsBackHandler",
			"hb:bidderError",
		])
			expect(say(type, payload)).not.toMatch(/undefined|null|NaN|object/);
	});

	// A new event in the module must get its words here, not its name on the page
	it("has words for every event the auction logs", async () => {
		vi.useFakeTimers();
		const pbjs = fakePbjs();
		Object.assign(window, { pbjs });
		mountSlot(TOP_SLOT_ID);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(null, { status: 204 })),
		);
		try {
			const { initAds } = await loadModule();
			void initAds();
			await vi.advanceTimersByTimeAsync(SHORT_MS);
			expect(pbjs.onEvent).toHaveBeenCalled();
			const prebid = pbjs.onEvent.mock.calls.map(([name]) => `hb:${name}`);
			const source = readFileSync("modules/prebid.auction.js", "utf8");
			const own = [...source.matchAll(/logEvent\(\s*"([^"]+)"/g)].map(
				([, name]) => name,
			);
			expect(own.length).toBeGreaterThan(4);
			const unnamed = [...prebid, ...own].filter((type) => say(type) === type);
			expect(unnamed).toEqual([]);
		} finally {
			vi.useRealTimers();
			vi.unstubAllGlobals();
			document.body.replaceChildren();
			Reflect.deleteProperty(window, "pbjs");
			Reflect.deleteProperty(window, "__ads");
		}
	});
});
