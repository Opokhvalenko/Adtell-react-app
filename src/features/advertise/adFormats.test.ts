import { describe, expect, it } from "vitest";
import {
	MEDIUM_BANNER_SIZES,
	PHONE_BANNER_SIZES,
	RECTANGLE_SIZES,
	WIDE_BANNER_SIZES,
} from "@/components/ads/placements";
import { SIDE_SIZES, topBannerSizes } from "../../../modules/prebid.auction.js";
import { AD_FORMATS, sizeLabel, sizeParts } from "./adFormats";

const MIN_WIDTH = 280;
const MAX_WIDTH = 1920;

/** Every size the auction module asks bidders for, at any screen width. */
function auctionSizes(): Set<string> {
	const sizes = new Set<string>();
	for (let width = MIN_WIDTH; width <= MAX_WIDTH; width += 1) {
		for (const [w, h] of topBannerSizes(width)) sizes.add(`${w}x${h}`);
	}
	for (const [w, h] of SIDE_SIZES) sizes.add(`${w}x${h}`);
	return sizes;
}

const offered = AD_FORMATS.flatMap((f) => [...f.sizes]);

describe("AD_FORMATS", () => {
	it("offers only sizes the auction asks bidders for", () => {
		const asked = auctionSizes();
		for (const size of offered) expect(asked).toContain(size);
	});

	it("offers every size the layouts reserve", () => {
		for (const size of [
			...WIDE_BANNER_SIZES,
			...MEDIUM_BANNER_SIZES,
			...PHONE_BANNER_SIZES,
			...RECTANGLE_SIZES,
		]) {
			expect(offered).toContain(size);
		}
	});

	it("has a size, a drawable first size and a unique id in every format", () => {
		const ids = AD_FORMATS.map((f) => f.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const format of AD_FORMATS) {
			expect(format.sizes.length).toBeGreaterThan(0);
			for (const size of format.sizes) expect(sizeParts(size)).not.toBeNull();
		}
	});
});

describe("sizeParts / sizeLabel", () => {
	it("reads width and height", () => {
		expect(sizeParts("970x90")).toEqual({ w: 970, h: 90 });
		expect(sizeLabel("970x90")).toBe("970×90");
	});

	it.each(["", "970", "970x", "x90", "0x90", "970x90x1", "-1x90"])(
		"rejects %j",
		(size) => {
			expect(sizeParts(size)).toBeNull();
		},
	);
});
