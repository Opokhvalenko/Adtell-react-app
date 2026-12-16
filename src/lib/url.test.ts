import { describe, expect, it } from "vitest";
import { IMAGE_URL_MAX, toHttpsImageUrl, toHttpUrl } from "./url";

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

describe("toHttpsImageUrl", () => {
	const longUrl = (length: number) => {
		const head = "https://img.test/";
		return `${head}${"a".repeat(length - head.length)}`;
	};

	it.each([
		["https://img.test/a.jpg?w=800", "https://img.test/a.jpg?w=800"],
		["  https://IMG.test/a.png ", "https://img.test/a.png"],
		["https://bücher.test/ä.png", "https://xn--bcher-kva.test/%C3%A4.png"],
	])("keeps the https picture %j", (value, expected) => {
		expect(toHttpsImageUrl(value)).toBe(expected);
	});

	it.each([
		"http://img.test/a.jpg",
		"/img/a.png",
		"//img.test/a.png",
		"img.png",
		"javascript:alert(1)",
		"data:image/png;base64,iVBORw0KGgo=",
		"blob:https://img.test/1",
		"https://user:pass@img.test/a.png",
		"https://user@img.test/a.png",
		"",
		"   ",
	])("refuses %j", (value) => {
		expect(toHttpsImageUrl(value)).toBeNull();
	});

	it.each([null, undefined, 42, {}, ["https://img.test/a.png"]])(
		"refuses the non-string %j",
		(value) => {
			expect(toHttpsImageUrl(value)).toBeNull();
		},
	);

	it("keeps an address of exactly the limit and refuses one character more", () => {
		expect(toHttpsImageUrl(longUrl(IMAGE_URL_MAX))).toBe(
			longUrl(IMAGE_URL_MAX),
		);
		expect(toHttpsImageUrl(longUrl(IMAGE_URL_MAX + 1))).toBeNull();
	});

	it("counts the characters the server sent, not the percent-encoded form", () => {
		// 900 Cyrillic letters: about 5400 characters once encoded, still a valid picture
		const value = `https://img.test/${"ж".repeat(900)}.png`;
		expect(value.length).toBeLessThanOrEqual(IMAGE_URL_MAX);
		const href = toHttpsImageUrl(value);
		expect(href).toMatch(/^https:\/\/img\.test\/%D0%B6/);
		expect(href?.length).toBeGreaterThan(IMAGE_URL_MAX);
	});
});
