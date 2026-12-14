import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	AD_FRAME_MESSAGE,
	AD_FRAME_SRC,
} from "../../modules/prebid.auction.js";

/** The static frame page: jsdom cannot run it (no real frames), e2e/ads.spec.ts does. */
const page = readFileSync(
	resolve(__dirname, "../../public", AD_FRAME_SRC.slice(1)),
	"utf8",
);

describe("public/ad-frame.html", () => {
	it("speaks the same messages as the module", () => {
		expect(page).toContain(`"${AD_FRAME_MESSAGE.connect}"`);
		expect(page).toContain(`"${AD_FRAME_MESSAGE.rendered}"`);
	});

	it("keeps its guards: only framed in an opaque sandbox, only the parent, only one port", () => {
		expect(page).toContain(
			'if (window.origin !== "null" || window.parent === window) return;',
		);
		expect(page).toContain("event.source !== window.parent");
		expect(page).toContain("event.ports.length !== 1");
		// later messages on the port are ignored
		expect(page).toContain("port.onmessage = null;");
	});
});
