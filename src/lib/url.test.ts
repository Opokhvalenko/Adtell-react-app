import { describe, expect, it } from "vitest";
import { toHttpUrl } from "./url";

describe("toHttpUrl", () => {
	it.each([
		["https://news.test/a?b=1", "https://news.test/a?b=1"],
		["http://news.test", "http://news.test/"],
		["HTTPS://News.Test/x", "https://news.test/x"],
		["  https://news.test/x  ", "https://news.test/x"],
		["https://bücher.test/ä", "https://xn--bcher-kva.test/%C3%A4"],
	])("keeps the web URL %j", (value, expected) => {
		expect(toHttpUrl(value)).toBe(expected);
	});

	it.each([
		"javascript:alert(1)",
		"  JAVASCRIPT:alert(1)",
		"java\tscript:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"vbscript:msgbox(1)",
		"file:///etc/passwd",
		"mailto:a@b.test",
		"/relative/path",
		"//news.test/x?",
		"not a url",
		"",
		"   ",
	])("rejects %j without a base", (value) => {
		expect(toHttpUrl(value)).toBeNull();
	});

	it.each([null, undefined, 42, {}, ["https://news.test"]])(
		"rejects the non-string %j",
		(value) => {
			expect(toHttpUrl(value)).toBeNull();
		},
	);

	it("resolves a relative value against the base", () => {
		expect(toHttpUrl("/x", "https://news.test/story/1")).toBe(
			"https://news.test/x",
		);
		expect(toHttpUrl("img.png", "https://news.test/story/1")).toBe(
			"https://news.test/story/img.png",
		);
	});

	it("a base never makes another scheme safe", () => {
		expect(toHttpUrl("javascript:alert(1)", "https://news.test/")).toBeNull();
		expect(toHttpUrl("/x", "javascript:alert(1)")).toBeNull();
	});
});
