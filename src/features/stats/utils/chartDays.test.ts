import { describe, expect, it } from "vitest";
import type { StatRow } from "../types";
import { chartDays } from "./chartDays";

/** 8 days of events are kept: 22 Dec is the first day that still has all of them. */
const TODAY = "2026-12-29";
const FIRST_FULL = "2026-12-22";
const PARTLY_DELETED = "2026-12-21";

const row = (day: string, count = 10): StatRow => ({
	day,
	count,
	wins: 2,
	cpmAvg: 1.5,
});
const names = (rows: StatRow[], from: string, to: string) =>
	chartDays(rows, from, to, TODAY).map((d) => d.day);
const marked = (rows: StatRow[], from: string, to: string) =>
	chartDays(rows, from, to, TODAY)
		.filter((d) => d.part !== null)
		.map((d) => [d.day, d.part]);

describe("chartDays", () => {
	it("30 days: starts at the first day that still has data and marks both incomplete days", () => {
		const rows = [row(PARTLY_DELETED), row("2026-12-25"), row(TODAY)];
		const from = "2026-11-30";
		expect(names(rows, from, TODAY)).toEqual([
			PARTLY_DELETED,
			FIRST_FULL,
			"2026-12-23",
			"2026-12-24",
			"2026-12-25",
			"2026-12-26",
			"2026-12-27",
			"2026-12-28",
			TODAY,
		]);
		expect(marked(rows, from, TODAY)).toEqual([
			[PARTLY_DELETED, "partlyDeleted"],
			[TODAY, "today"],
		]);
	});

	it("adds up the events of a day; its price is the average over all its wins", () => {
		const day = "2026-12-28";
		const [only] = chartDays(
			[
				{ day, event: "pageLoad", count: 50, wins: 0, cpmAvg: null },
				{ day, event: "bidWon", count: 30, wins: 30, cpmAvg: 1 },
				{ day, event: "win", count: 10, wins: 10, cpmAvg: 3 },
			],
			day,
			day,
			TODAY,
		);
		expect(only).toEqual({ day, count: 90, wins: 40, cpmAvg: 1.5, part: null });
	});

	it("exactly 8 days: 8 places, only today is marked", () => {
		const rows = [row("2026-12-25")];
		expect(names(rows, FIRST_FULL, TODAY)).toHaveLength(8);
		expect(marked(rows, FIRST_FULL, TODAY)).toEqual([[TODAY, "today"]]);
	});

	it("a deleted day without rows gets no place", () => {
		expect(names([row(FIRST_FULL)], "2026-10-01", FIRST_FULL)).toEqual([
			FIRST_FULL,
		]);
	});

	it("a range that is all deleted has no days", () => {
		expect(names([], "2026-11-01", "2026-11-30")).toEqual([]);
	});

	it("at the start of a month last month has only its last days", () => {
		const days = chartDays(
			[row("2026-12-30")],
			"2026-12-01",
			"2026-12-31",
			"2027-01-03",
		);
		expect(days.map((d) => d.day)).toEqual([
			"2026-12-27",
			"2026-12-28",
			"2026-12-29",
			"2026-12-30",
			"2026-12-31",
		]);
		expect(days.every((d) => d.part === null)).toBe(true);
	});

	it("a range that ends in the future stops today", () => {
		expect(names([row(TODAY)], "2026-12-28", "2026-12-31")).toEqual([
			"2026-12-28",
			TODAY,
		]);
	});

	it("a range without today marks nothing", () => {
		expect(marked([row("2026-12-27")], "2026-12-26", "2026-12-28")).toEqual([]);
	});

	it("one day", () => {
		expect(
			chartDays([row("2026-12-27")], "2026-12-27", "2026-12-27", TODAY),
		).toEqual([
			{ day: "2026-12-27", count: 10, wins: 2, cpmAvg: 1.5, part: null },
		]);
	});

	it("a day without events counts zero, and without wins has no price, not a price of 0", () => {
		const [quiet, noWins] = chartDays(
			[{ day: "2026-12-28", count: 5, wins: 0, cpmAvg: null }],
			"2026-12-27",
			"2026-12-28",
			TODAY,
		);
		expect(quiet).toMatchObject({ count: 0, wins: 0, cpmAvg: null });
		expect(noWins).toMatchObject({ count: 5, wins: 0, cpmAvg: null });
	});

	it("draws a day the server is already in when this clock is behind, and skips a row without a day", () => {
		expect(
			names([row("2026-12-30"), { day: null, count: 1 }], TODAY, "2026-12-31"),
		).toEqual([TODAY, "2026-12-30"]);
	});
});
