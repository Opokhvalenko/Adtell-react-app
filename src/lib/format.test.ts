import { describe, expect, it } from "vitest";
import {
	DATE_UNKNOWN,
	formatAbsoluteDate,
	formatArticleDate,
	formatCount,
	formatDayRange,
	sourceName,
} from "./format";

const NOW = Date.parse("2026-12-08T12:00:00Z");

describe("formatArticleDate", () => {
	it("formats the raw Date.toString() value the API sends today", () => {
		expect(
			formatArticleDate(
				"Sun Oct 05 2025 20:04:34 GMT+0000 (Coordinated Universal Time)",
				NOW,
			),
		).toBe("5 Oct 2025, 20:04");
	});

	it("formats an ISO date older than a day, with the year", () => {
		expect(formatArticleDate("2024-01-31T08:05:00Z", NOW)).toBe(
			"31 Jan 2024, 08:05",
		);
	});

	it.each([
		[undefined],
		[null],
		[""],
		["not a date"],
		["08.12"],
		["1"],
		["08.12 GMT+0000"],
	])("reads %s as unknown", (value) => {
		expect(formatArticleDate(value, NOW)).toBe(DATE_UNKNOWN);
	});

	it("uses minutes under an hour and hours under a day", () => {
		expect(formatArticleDate("2026-12-08T11:58:30Z", NOW)).toBe("1 min ago");
		expect(formatArticleDate("2026-12-08T11:15:00Z", NOW)).toBe("45 min ago");
		expect(formatArticleDate("2026-12-08T09:00:00Z", NOW)).toBe("3 h ago");
		expect(formatArticleDate("2026-12-07T12:00:01Z", NOW)).toBe("23 h ago");
	});

	it("switches to the full date at exactly one day", () => {
		expect(formatArticleDate("2026-12-07T12:00:00Z", NOW)).toBe(
			"7 Dec 2026, 12:00",
		);
	});

	it("reads a date in the future (clock skew) as just now", () => {
		expect(formatArticleDate("2026-12-08T12:30:00Z", NOW)).toBe("Just now");
	});
});

describe("formatAbsoluteDate", () => {
	it("always gives the full date, even for a recent one", () => {
		expect(formatAbsoluteDate("2026-12-08T11:59:00Z")).toBe(
			"8 Dec 2026, 11:59",
		);
	});

	it("returns null for a missing or broken value", () => {
		expect(formatAbsoluteDate(undefined)).toBeNull();
		expect(formatAbsoluteDate("nope")).toBeNull();
	});
});

describe("sourceName", () => {
	it("keeps the host without www", () => {
		expect(sourceName("https://www.bbc.co.uk/news/1")).toBe("bbc.co.uk");
		expect(sourceName("http://dev.to/post")).toBe("dev.to");
	});

	it.each([[undefined], [""], ["not a url"], ["javascript:alert(1)"]])(
		"returns null for %s",
		(value) => {
			expect(sourceName(value)).toBeNull();
		},
	);
});

describe("formatCount", () => {
	it.each([
		[0, "0"],
		[1240, "1,240"],
		[999_999, "999,999"],
		[1_000_000, "1M"],
		[2_147_483_647, "2.1B"],
	])("%i reads as %s", (value, text) => {
		expect(formatCount(value)).toBe(text);
	});
});

describe("formatDayRange", () => {
	it("names the year once when both days share it", () => {
		expect(formatDayRange("2026-11-09", "2026-12-09")).toBe(
			"9 Nov – 9 Dec 2026",
		);
	});

	it("names both years across New Year", () => {
		expect(formatDayRange("2026-12-10", "2027-01-09")).toBe(
			"10 Dec 2026 – 9 Jan 2027",
		);
	});

	it.each([
		["", "2026-12-09"],
		["2026-12-09", "9 Dec"],
		["2026-13-40", "2026-12-09"],
	])("is null for %j – %j", (from, to) => {
		expect(formatDayRange(from, to)).toBeNull();
	});
});
