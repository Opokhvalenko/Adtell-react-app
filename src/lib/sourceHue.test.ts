import { describe, expect, it } from "vitest";
import { SOURCE_HUES, sourceHue } from "./sourceHue";

describe("sourceHue", () => {
	it("gives one domain the same colour every time, whatever the case", () => {
		for (const domain of [
			"github.com",
			"nytimes.com",
			"arxiv.org",
			"medium.com",
			"bbc.co.uk",
		]) {
			expect(sourceHue(domain.toUpperCase())).toBe(sourceHue(domain));
		}
	});

	it("always picks from the fixed list", () => {
		for (const domain of ["", "a", "nytimes.com", "例え.jp", "x".repeat(500)]) {
			expect(SOURCE_HUES).toContain(sourceHue(domain));
		}
	});

	it("spreads different domains over several colours", () => {
		const domains = Array.from({ length: 40 }, (_, i) => `site${i}.com`);
		expect(new Set(domains.map(sourceHue)).size).toBeGreaterThan(4);
	});

	it("does not give one colour to domains whose letters differ only in high bits", () => {
		// a, i, q, y share the lowest three bits; a plain `% 8` hash colours them all the same
		const hues = ["a.com", "i.com", "q.com", "y.com"].map(sourceHue);
		expect(new Set(hues).size).toBeGreaterThan(1);
	});
});
