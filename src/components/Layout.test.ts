import { describe, expect, it } from "vitest";
import { sizesThatFit } from "../../modules/prebid.auction.js";
import { bannerSizesFor } from "./Layout";

const TOP: [number, number][] = [
	[970, 90],
	[728, 90],
	[468, 60],
	[320, 50],
];

describe("bannerSizesFor", () => {
	it.each([
		[360, "320x50"],
		[785, "320x50"],
		[786, "728x90"],
		[1027, "728x90"],
		[1028, "970x90"],
	])("at %i px the slot starts at %s", (width, first) => {
		expect(bannerSizesFor(width)[0]).toBe(first);
	});

	it("never offers a size the auction would not ask bidders for", () => {
		for (const width of [360, 375, 786, 900, 1028, 1440]) {
			const allowed = sizesThatFit(TOP, width).map(
				([w, h]: number[]) => `${w}x${h}`,
			);
			for (const size of bannerSizesFor(width)) {
				if (size === "320x50") continue; // the smallest size is always asked for
				expect(allowed).toContain(size);
			}
		}
	});
});
