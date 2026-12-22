import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** The source of dist/index.html: Vite copies its tags as written. */
const INDEX_HTML = readFileSync(resolve(__dirname, "../../index.html"), "utf8");

describe("index.html", () => {
	it("does not load Prebid: pages without ad slots must not download it", () => {
		const scriptTags = [...INDEX_HTML.matchAll(/<script\b[^>]*>/gi)].map(
			([tag]) => tag,
		);
		expect(scriptTags.length).toBeGreaterThan(0);
		for (const tag of scriptTags) expect(tag).not.toMatch(/prebid/i);
		// Nor anywhere else: a preload link or an inline loader would download it too
		expect(INDEX_HTML).not.toContain("/prebid/");
	});
});
