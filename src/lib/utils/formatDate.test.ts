import { describe, expect, it } from "vitest";
import {
	firstValidDate,
	formatArticleDate,
	formatRelative,
	newestDate,
	parseDate,
	toIsoDate,
} from "./formatDate";

const ISO = "2026-12-07T10:00:00.000Z";
// What the backend sent before it switched to ISO (`Date#toString()`).
const LEGACY = "Mon Dec 07 2026 10:00:00 GMT+0000 (Coordinated Universal Time)";
const NOW = Date.parse(ISO);
const UTC_EN = { locale: "en-US", timeZone: "UTC" } as const;
// ICU versions differ in the space before AM/PM (U+0020 vs U+202F).
const norm = (s: string) => s.replace(/\s/g, " ");

describe("parseDate", () => {
	it.each([
		["ISO", ISO, NOW],
		["legacy Date#toString", LEGACY, NOW],
		["null", null, null],
		["empty", "", null],
		["garbage", "08.12 yesterday-ish", null],
		// Date.parse alone accepts these as dates in 2001.
		["bare number", "5", null],
		["day.month", "08.12", null],
		["word + digit", "foo 1", null],
		["date only ISO", "2026-12-07", Date.parse("2026-12-07")],
	])("%s", (_label, value, expected) => {
		expect(parseDate(value)).toBe(expected);
	});
});

describe("firstValidDate", () => {
	it("skips empty and invalid values", () => {
		expect(firstValidDate("", ISO)).toBe(ISO);
		expect(firstValidDate("08.12", null, LEGACY)).toBe(LEGACY);
		expect(firstValidDate(ISO, LEGACY)).toBe(ISO);
	});
	it("is null when nothing is valid", () => {
		expect(firstValidDate(undefined, "", "5")).toBeNull();
	});
});

describe("toIsoDate", () => {
	it("normalises both formats to ISO", () => {
		expect(toIsoDate(ISO)).toBe(ISO);
		expect(toIsoDate(LEGACY)).toBe(ISO);
	});
	it("is undefined for invalid input", () => {
		expect(toIsoDate("nope")).toBeUndefined();
	});
});

describe("formatArticleDate", () => {
	it("formats ISO and legacy strings the same way", () => {
		expect(norm(formatArticleDate(ISO, UTC_EN))).toBe("Dec 7, 2026, 10:00 AM");
		expect(norm(formatArticleDate(LEGACY, UTC_EN))).toBe(
			"Dec 7, 2026, 10:00 AM",
		);
	});
	it("uses the reader's time zone across midnight", () => {
		const lateUtc = "2026-12-07T23:30:00.000Z";
		expect(norm(formatArticleDate(lateUtc, UTC_EN))).toBe(
			"Dec 7, 2026, 11:30 PM",
		);
		expect(
			norm(
				formatArticleDate(lateUtc, {
					locale: "en-US",
					timeZone: "Europe/Prague",
				}),
			),
		).toBe("Dec 8, 2026, 12:30 AM");
	});
	it.each([null, undefined, "", "garbage"])("returns '' for %s", (value) => {
		expect(formatArticleDate(value, UTC_EN)).toBe("");
	});
});

describe("formatRelative", () => {
	const ago = (ms: number) => new Date(NOW - ms).toISOString();
	const MIN = 60_000;
	const DAY = 24 * 60 * MIN;
	it.each([
		[ago(10_000), "now"],
		[ago(5 * MIN), "5 minutes ago"],
		[ago(2 * 60 * MIN), "2 hours ago"],
		[ago(24 * 60 * MIN), "yesterday"],
		[ago(8 * 24 * 60 * MIN), "last week"],
		[ago(45 * DAY), "last month"],
		[ago(359 * DAY), "11 months ago"],
		[ago(360 * DAY), "last year"],
		[ago(400 * DAY), "last year"],
		[ago(800 * DAY), "2 years ago"],
		[new Date(NOW + 2 * MIN).toISOString(), "now"],
		[new Date(NOW + 10 * MIN).toISOString(), ""],
	])("%s → %s", (value, expected) => {
		expect(formatRelative(value, NOW, { locale: "en-US" })).toBe(expected);
	});
	it("returns '' for invalid input", () => {
		expect(formatRelative("garbage", NOW)).toBe("");
	});
});

describe("newestDate", () => {
	it("picks the latest valid date and keeps its original text", () => {
		expect(newestDate([ISO, "2026-12-08T09:00:00.000Z", null, "bad"])).toBe(
			"2026-12-08T09:00:00.000Z",
		);
		expect(newestDate([LEGACY])).toBe(LEGACY);
	});
	it("is null when nothing parses", () => {
		expect(newestDate([null, "", "bad"])).toBeNull();
	});
});
