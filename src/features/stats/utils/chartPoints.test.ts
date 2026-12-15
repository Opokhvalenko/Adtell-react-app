import { describe, expect, it } from "vitest";
import type { StatRow } from "../types";
import { dailyPoints } from "./chartPoints";

describe("dailyPoints", () => {
	it("adds up several events of one day into one point", () => {
		const rows: StatRow[] = [
			{ day: "2026-12-13", event: "auctionInit", count: 10, wins: 0 },
			{ day: "2026-12-13", event: "bidWon", count: 4, wins: 4, cpmAvg: 2 },
			{ day: "2026-12-14", event: "auctionInit", count: 7, wins: 0 },
		];
		expect(dailyPoints(rows, ["day", "event"])).toEqual([
			{ day: "2026-12-13", count: 14, wins: 4, cpmAvg: 2 },
			{ day: "2026-12-14", count: 7, wins: 0 },
		]);
	});

	it("weights the day's CPM by wins, not a plain average of rows", () => {
		const rows: StatRow[] = [
			{ day: "2026-12-13", adapter: "prebid", wins: 1, cpmAvg: 10 },
			{ day: "2026-12-13", adapter: "adtell", wins: 3, cpmAvg: 2 },
		];
		const [point] = dailyPoints(rows, ["day", "adapter"]);
		expect(point.cpmAvg).toBe(4);
	});

	it("leaves no CPM (a gap) for a day without wins", () => {
		const rows: StatRow[] = [
			{
				day: "2026-12-13",
				event: "bidRequested",
				count: 3,
				wins: 0,
				cpmAvg: null,
			},
		];
		const [point] = dailyPoints(rows, ["day", "event"]);
		expect(point).not.toHaveProperty("cpmAvg");
		expect(point.count).toBe(3);
	});

	it("leaves no CPM for a day without wins even when a row carries one", () => {
		const rows: StatRow[] = [
			{ day: "2026-12-13", adapter: "prebid", count: 2, wins: 0, cpmAvg: 1.5 },
			{ day: "2026-12-13", adapter: "adtell", count: 1, wins: 0, cpmAvg: 3 },
		];
		const [point] = dailyPoints(rows, ["day", "adapter"]);
		expect(point).toEqual({ day: "2026-12-13", count: 3, wins: 0 });
	});

	it("sorts days ascending whatever order the rows come in", () => {
		const rows: StatRow[] = [
			{ day: "2026-12-14", event: "bidWon", count: 1 },
			{ day: "2026-12-01", event: "bidWon", count: 1 },
			{ day: "2026-12-13", event: "auctionEnd", count: 1 },
			{ day: "2026-12-01", event: "auctionEnd", count: 1 },
		];
		expect(
			dailyPoints(rows, ["day", "event", "adapter"]).map((p) => p.day),
		).toEqual(["2026-12-01", "2026-12-13", "2026-12-14"]);
	});

	it("drops rows with a missing or empty day", () => {
		const rows: StatRow[] = [
			{ event: "bidWon", count: 5 },
			{ day: "", event: "bidWon", count: 5 },
			{ day: "2026-12-13", event: "bidWon", count: 1 },
		];
		expect(dailyPoints(rows, ["day", "event"])).toEqual([
			{ day: "2026-12-13", count: 1 },
		]);
	});

	it("gives no points for no rows", () => {
		expect(dailyPoints([], ["day", "event"])).toEqual([]);
	});

	it("never puts null counts in a point", () => {
		const [point] = dailyPoints(
			[{ day: "2026-12-13", event: "bidWon" }],
			["day", "event"],
		);
		expect(point).toEqual({ day: "2026-12-13" });
	});

	it("returns Day-only rows as they are, even a row with no wins and a CPM", () => {
		const rows: StatRow[] = [
			{ day: "2026-12-14", count: 2, wins: 0, cpmAvg: 1.5 },
			{ day: "2026-12-13", count: 9, wins: 1, cpmAvg: 3 },
		];
		expect(dailyPoints(rows, ["day"])).toBe(rows);
	});

	it("returns rows as they are when there is no Day to add up along", () => {
		const rows: StatRow[] = [
			{ event: "bidWon", count: 4, wins: 4, cpmAvg: 2 },
			{ event: "auctionInit", count: 10, wins: 0 },
		];
		expect(dailyPoints(rows, ["event"])).toBe(rows);
		expect(dailyPoints(rows, ["event", "adapter"])).toBe(rows);
	});
});
