import { describe, expect, it } from "vitest";
import {
	HOUSE_BOTTOM_SLOT_ID,
	HOUSE_TOP_SLOT_ID,
	INLINE_SLOT_ID,
	LEFT_SLOT_ID,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";
import { OWN_AD_SERVER_ADAPTER, PREBID_ADAPTER } from "@/config/analytics";
import { PREBID_ADAPTER as RELAYED_ADAPTER } from "../../../modules/analytics.module.js";
import {
	OWN_AD_SERVER,
	pickWinner,
	winPayload,
} from "../../../modules/prebid.auction.js";
import { bidderName, OWN_AD_SERVER_BIDDER, slotName } from "./auctionNames";
import { AUCTION_TEXT } from "./auctionText";

describe("auction names", () => {
	it("names every slot the site has", () => {
		expect(
			[
				TOP_SLOT_ID,
				RIGHT_SLOT_ID,
				LEFT_SLOT_ID,
				INLINE_SLOT_ID,
				HOUSE_TOP_SLOT_ID,
				HOUSE_BOTTOM_SLOT_ID,
			].map(slotName),
		).toEqual([
			"Banner",
			"300×250 box",
			"Left box",
			"In-feed box",
			"Top house ad",
			"Bottom house ad",
		]);
	});

	it("names the bidders", () => {
		expect(bidderName(OWN_AD_SERVER_BIDDER)).toBe("AdTell ad");
		expect(bidderName("adtelligent")).toBe("Adtelligent");
		expect(bidderName("bidmatic")).toBe("Bidmatic");
	});

	// Codes come from page events: prototype keys must not return a function or an object
	it.each(["ad-x", "constructor", "__proto__", "toString"])(
		"shows an unknown code %s as it is",
		(code) => {
			expect(slotName(code)).toBe(code);
			expect(bidderName(code)).toBe(code);
		},
	);

	it("uses the auction's own ad server code", () => {
		expect(OWN_AD_SERVER_BIDDER).toBe(OWN_AD_SERVER);
	});

	// Stats names adapters by these values: the auction must send exactly them
	it("sends the adapter values Stats knows", () => {
		expect(winPayload({ bidderCode: OWN_AD_SERVER }).adapter).toBe(
			OWN_AD_SERVER_ADAPTER,
		);
		expect(winPayload({ bidder: "adtelligent" }).adapter).toBe(PREBID_ADAPTER);
		expect(RELAYED_ADAPTER).toBe(PREBID_ADAPTER);
	});

	// AUCTION_TEXT.howItWorks says this: if the rule changes, change the text too
	it("an AdTell ad beats a higher bid", () => {
		const own = { bidder: OWN_AD_SERVER, bidderCode: OWN_AD_SERVER, cpm: 1 };
		const adtelligent = { bidder: "adtelligent", cpm: 5 };
		expect(pickWinner([adtelligent, own], null)).toBe(own);
		expect(pickWinner([adtelligent], null)).toBe(adtelligent);
	});

	it("without an AdTell ad the slot's preferred partner wins, even with a lower bid", () => {
		const adtelligent = { bidderCode: "adtelligent", cpm: 5 };
		const bidmatic = { bidderCode: "bidmatic", cpm: 0.2 };
		expect(pickWinner([adtelligent, bidmatic], "bidmatic")).toBe(bidmatic);
		// «when it bids»: otherwise the slot goes to another bid
		expect(pickWinner([adtelligent], "bidmatic")).toBe(adtelligent);
		expect(AUCTION_TEXT.howItWorks).toContain(
			"If there is none, the slot's preferred partner wins when it bids: Adtelligent for the banner, Bidmatic for the 300×250 box.",
		);
	});
});
