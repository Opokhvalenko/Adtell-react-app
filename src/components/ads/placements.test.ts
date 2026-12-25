import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { topBannerSizes } from "../../../modules/prebid.auction.js";
import { AD_FIT_MIN_PX, bannerSizesFor } from "./placements";

/** Tailwind's breakpoints are rem at the browser's default 16 px. */
const ROOT_FONT_PX = 16;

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

describe("ad-fit breakpoint (AFE-R86)", () => {
	it("is the narrowest width where the phone banner fits beside the gutters", () => {
		expect(AD_FIT_MIN_PX).toBe(354);
		expect(bannerSizesFor(AD_FIT_MIN_PX)).toEqual(["320x50"]);
		expect(bannerSizesFor(AD_FIT_MIN_PX - 1)).toEqual(["320x50"]);
	});

	it("index.css sets the same width, so the ad rows drop the gutters exactly below it", () => {
		const css = readFileSync(resolve(__dirname, "../../index.css"), "utf8");
		// Only the plain `@theme` block makes a breakpoint variant; `@theme inline` would not
		const theme = css.match(/@theme\s*\{([^}]*)\}/)?.[1] ?? "";
		const rem = theme.match(/--breakpoint-ad-fit:\s*([\d.]+)rem;/)?.[1];
		expect(rem).toBeDefined();
		expect(Number(rem) * ROOT_FONT_PX).toBe(AD_FIT_MIN_PX);
	});
});
