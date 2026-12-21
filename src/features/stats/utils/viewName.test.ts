import { describe, expect, it } from "vitest";
import {
	checkViewName,
	effectiveViewName,
	VIEW_NAME_MAX,
	VIEW_NAME_TEXT,
	viewNameKey,
} from "./viewName";

const check = (raw: string) => checkViewName(effectiveViewName(raw));
const key = (raw: string) => viewNameKey(effectiveViewName(raw));

describe("effectiveViewName", () => {
	it("trims and composes the name", () => {
		expect(effectiveViewName("  Cafe\u0301 ")).toBe("Café");
	});

	it.each(["", "   ", "\u00a0\t"])("saves %j as «Default»", (raw) => {
		expect(effectiveViewName(raw)).toBe(VIEW_NAME_TEXT.defaultName);
	});
});

describe("checkViewName", () => {
	it.each([
		"Daily wins",
		"Огляд за день",
		"😀 test",
		"x".repeat(VIEW_NAME_MAX),
		"😀".repeat(VIEW_NAME_MAX),
		"a\u00a0b", // NBSP inside is a space, not an invisible character
	])("accepts %j", (raw) => {
		expect(check(raw)).toBeNull();
	});

	it("counts code points after NFC, as the backend (U+0958 becomes two)", () => {
		expect(check("\u0958".repeat(30))).toBeNull();
		expect(check("\u0958".repeat(31))).toBe(VIEW_NAME_TEXT.tooLong);
	});

	it(`refuses ${VIEW_NAME_MAX + 1} characters`, () => {
		expect(check("x".repeat(VIEW_NAME_MAX + 1))).toBe(VIEW_NAME_TEXT.tooLong);
	});

	it.each([
		["zero-width joiner (emoji family)", "👨\u200d👩\u200d👧"],
		["zero-width space", "a\u200bb"],
		["right-to-left override", "a\u202eb"],
		["Hangul filler", "\u3164"],
		["braille blank", "\u2800"],
		["control character", "a\u0007b"],
		["line separator", "a\u2028b"],
		["private use", "a\ue000b"],
		["lone surrogate half", "a\ud800b"],
		["paragraph separator", "a\u2029b"],
		["Hangul choseong filler", "\u115f"],
		["Hangul jungseong filler", "\u1160"],
		["halfwidth Hangul filler", "\uffa0"],
		["combining mark only (nothing visible)", "\u0301"],
		["combining mark between spaces", " \u0301 "],
	])("refuses a %s", (_label, raw) => {
		expect(check(raw)).toBe(VIEW_NAME_TEXT.invisible);
	});
});

describe("viewNameKey", () => {
	it.each([
		["wins ", "Wins"],
		["Wins\u00a0by adapter", "wins by adapter"],
		["E\u0301te", "Éte"],
		["ОГЛЯД", "огляд"],
		["", "Default"],
	])("%j and %j are one name", (a, b) => {
		expect(key(a)).toBe(key(b));
	});

	it("composes on its own, not only through effectiveViewName", () => {
		expect(viewNameKey("E\u0301")).toBe("\u00e9");
	});

	it("keeps different names apart", () => {
		expect(key("Wins")).not.toBe(key("Wins 2"));
	});
});
