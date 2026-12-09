import { describe, expect, it } from "vitest";
import { topBannerSizes } from "../../../modules/prebid.auction.js";
import { bannerSizesFor } from "./placements";

describe("bannerSizesFor", () => {
	it.each([
		[360, "320x50"],
		[761, "320x50"],
		[762, "728x90"],
		[1003, "728x90"],
		[1004, "970x90"],
		[1440, "970x90"],
	])("at %i px the banner is %s, and only that size", (width, size) => {
		expect(bannerSizesFor(width)).toEqual([size]);
	});

	it("matches the one size the auction asks bidders for, at every width", () => {
		for (let width = 280; width <= 1920; width += 1) {
			const asked = topBannerSizes(width).map(
				([w, h]: number[]) => `${w}x${h}`,
			);
			expect(bannerSizesFor(width)).toEqual(asked);
		}
	});
});
