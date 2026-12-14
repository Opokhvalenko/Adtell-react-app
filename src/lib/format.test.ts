import { describe, expect, it } from "vitest";
import { withTimeZone } from "@/test/withTimeZone";
import {
	DATE_TEXT,
	firstValidDate,
	formatAbsoluteDate,
	formatArticleDate,
	formatCount,
	formatDayMonth,
	formatDayRange,
	formatFullCount,
	formatFullDate,
	formatMonthYear,
	parseDate,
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
		["foo 2001"],
		["Room 101, 2024"],
		["2026/12/07"],
	])("reads %s as unknown", (value) => {
		expect(formatArticleDate(value, NOW)).toBe(DATE_TEXT.unknown);
	});

	it("keeps the visible unknown-date text", () => {
		expect(formatArticleDate("foo 2001", NOW)).toBe("Date unknown");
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

	it("reads a date up to 5 min ahead (clock skew) as just now", () => {
		expect(formatArticleDate("2026-12-08T12:05:00Z", NOW)).toBe("Just now");
	});

	it("gives the full date for a date further ahead, never just now", () => {
		expect(formatArticleDate("2026-12-08T12:05:01Z", NOW)).toBe(
			"8 Dec 2026, 12:05",
		);
		expect(formatArticleDate("2026-12-11T12:00:00Z", NOW)).toBe(
			"11 Dec 2026, 12:00",
		);
	});
});

describe("parseDate", () => {
	it("accepts ISO with or without time and the Date.toString() text", () => {
		expect(parseDate("2026-12-07")?.toISOString()).toBe(
			"2026-12-07T00:00:00.000Z",
		);
		expect(parseDate(" 2026-12-07T10:00:00.000Z ")?.toISOString()).toBe(
			"2026-12-07T10:00:00.000Z",
		);
		expect(
			parseDate(
				"Mon Dec 07 2026 10:00:00 GMT+0200 (Eastern European Standard Time)",
			)?.toISOString(),
		).toBe("2026-12-07T08:00:00.000Z");
	});

	it("accepts an ISO offset and converts it to UTC", () => {
		expect(parseDate("2026-12-07T10:00:00+02:00")?.toISOString()).toBe(
			"2026-12-07T08:00:00.000Z",
		);
	});

	it.each([
		["2026-12-07T10:00:00"],
		["2026-12-07T10:00"],
		["2026-12-07Tgarbage"],
		["2026-12-07T10:00:00Z trailing"],
		["2026-02-30"],
		["2026-02-29T10:00:00Z"],
		["2026-04-31T10:00:00Z"],
		["Sun Oct 05 2025 20:04:34 GMT+0000 junk"],
	])("rejects %j (no zone, or not ISO)", (value) => {
		expect(parseDate(value)).toBeNull();
	});

	it("accepts a real leap day", () => {
		expect(parseDate("2028-02-29")?.toISOString()).toBe(
			"2028-02-29T00:00:00.000Z",
		);
	});

	it("rejects a right shape with an impossible value", () => {
		expect(parseDate("2026-13-45T10:00:00Z")).toBeNull();
	});
});

describe("firstValidDate", () => {
	const CREATED = "2025-10-05T20:04:34.000Z";

	it("prefers the first valid value", () => {
		expect(firstValidDate("2025-10-01T08:00:00Z", CREATED)).toBe(
			"2025-10-01T08:00:00Z",
		);
	});

	it.each([[undefined], [null], [""], ["   "], ["garbage"], ["08.12"]])(
		"falls back when the first value is %j",
		(pubDate) => {
			expect(firstValidDate(pubDate, CREATED)).toBe(CREATED);
		},
	);

	it("prefers a plausible later value over one far in the future", () => {
		expect(firstValidDate("2999-01-01T00:00:00Z", CREATED)).toBe(CREATED);
	});

	it("keeps a far-future value when it is the only date", () => {
		expect(firstValidDate("2999-01-01T00:00:00Z", "nope")).toBe(
			"2999-01-01T00:00:00Z",
		);
	});

	it("returns null when nothing is a date", () => {
		expect(firstValidDate(undefined, "nope")).toBeNull();
		expect(firstValidDate()).toBeNull();
	});
});

describe("formatAbsoluteDate", () => {
	it("always gives the full date, even for a recent one", () => {
		expect(formatAbsoluteDate("2026-12-08T11:59:00Z")).toBe(
			"8 Dec 2026, 11:59",
		);
	});

	it("takes a Date as well, and null for an invalid one", () => {
		expect(formatAbsoluteDate(new Date("2026-12-08T11:59:00Z"))).toBe(
			"8 Dec 2026, 11:59",
		);
		expect(formatAbsoluteDate(new Date(Number.NaN))).toBeNull();
	});

	it("returns null for a missing or broken value", () => {
		expect(formatAbsoluteDate(undefined)).toBeNull();
		expect(formatAbsoluteDate("nope")).toBeNull();
	});
});

describe("dates in the visitor's zone (switches TZ at runtime: formatters are built per call)", () => {
	it("runs every other test in UTC (the pin in setup is active)", () => {
		expect(new Date("2026-06-01T00:00:00Z").getHours()).toBe(0);
	});

	it("shows an exact time in Prague time, from a string or a Date", async () => {
		await withTimeZone("Europe/Prague", () => {
			expect(formatAbsoluteDate("2026-12-14T10:31:00Z")).toBe(
				"14 Dec 2026, 11:31",
			);
			expect(formatAbsoluteDate(new Date("2026-12-14T06:27:00Z"))).toBe(
				"14 Dec 2026, 07:27",
			);
		});
	});

	it("moves to the next day after local midnight, as 00:30 and not 24:30", async () => {
		await withTimeZone("Europe/Prague", () => {
			expect(formatAbsoluteDate("2026-12-14T23:30:00Z")).toBe(
				"15 Dec 2026, 00:30",
			);
		});
	});

	it("moves a card date to the day before in Los Angeles", async () => {
		await withTimeZone("America/Los_Angeles", () => {
			expect(formatArticleDate("2026-12-06T05:00:00Z", NOW)).toBe(
				"5 Dec 2026, 21:00",
			);
		});
	});

	it("shows a card date far ahead in local time too", async () => {
		await withTimeZone("Europe/Prague", () => {
			expect(formatArticleDate("2026-12-11T12:00:00Z", NOW)).toBe(
				"11 Dec 2026, 13:00",
			);
		});
	});

	it("skips the hour that does not exist when Prague moves to summer time", async () => {
		await withTimeZone("Europe/Prague", () => {
			expect(formatAbsoluteDate("2026-03-29T00:59:00Z")).toBe(
				"29 Mar 2026, 01:59",
			);
			expect(formatAbsoluteDate("2026-03-29T01:00:00Z")).toBe(
				"29 Mar 2026, 03:00",
			);
		});
	});

	it.each(["UTC", "America/Los_Angeles", "Asia/Tokyo", "Pacific/Kiritimati"])(
		"keeps a day with no time as that day, without a time, in %s",
		async (zone) => {
			await withTimeZone(zone, () => {
				expect(formatAbsoluteDate("2026-12-07")).toBe("7 Dec 2026");
				expect(formatArticleDate("2026-12-07", NOW)).toBe("7 Dec 2026");
				expect(formatAbsoluteDate(" 2026-12-07 ")).toBe("7 Dec 2026");
				expect(formatArticleDate(" 2026-12-07 ", NOW)).toBe("7 Dec 2026");
			});
		},
	);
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

describe("formatFullCount", () => {
	it.each([
		[0, "0"],
		[1234, "1,234"],
		[1_500_000, "1,500,000"],
		[2_147_483_647, "2,147,483,647"],
	])("%i reads as %s on every device", (value, text) => {
		expect(formatFullCount(value)).toBe(text);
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
		["2026-02-30", "2026-03-04"],
	])("is null for %j – %j", (from, to) => {
		expect(formatDayRange(from, to)).toBeNull();
	});

	it("names one day once", () => {
		expect(formatDayRange("2026-12-14", "2026-12-14")).toBe("14 Dec 2026");
	});
});

describe("day formatters for YYYY-MM-DD", () => {
	it("formats the chart axis day", () => {
		expect(formatDayMonth("2026-12-13")).toBe("13 Dec");
	});

	it("formats the calendar title", () => {
		expect(formatMonthYear("2026-12-01")).toBe("December 2026");
	});

	// ICU versions differ on the comma after the weekday
	it("formats the calendar day name", () => {
		expect(formatFullDate("2026-12-01")).toMatch(/^Tuesday,? 1 December 2026$/);
	});

	it.each(["2026-02-30", "2026-12-1", "13 Dec", ""])(
		"is null for %j",
		(value) => {
			expect(formatDayMonth(value)).toBeNull();
			expect(formatMonthYear(value)).toBeNull();
			expect(formatFullDate(value)).toBeNull();
		},
	);

	// A day is the same in every zone: no shift near midnight
	it.each(["Pacific/Kiritimati", "Pacific/Pago_Pago"])(
		"keeps the day under %s",
		async (zone) => {
			await withTimeZone(zone, () => {
				expect(formatDayMonth("2026-12-31")).toBe("31 Dec");
				expect(formatMonthYear("2026-12-01")).toBe("December 2026");
			});
		},
	);
});
