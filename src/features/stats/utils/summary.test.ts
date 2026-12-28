import { describe, expect, it } from "vitest";
import {
	pageRangeLabel,
	summarizeStats,
	toggleMetricKey,
	visibleRows,
} from "./summary";

describe("summarizeStats", () => {
	it("adds up events and wins", () => {
		const s = summarizeStats([
			{ count: 10, wins: 2 },
			{ count: 5, wins: 0 },
		]);
		expect(s.count).toBe(15);
		expect(s.wins).toBe(2);
	});

	it("weights the average CPM by wins", () => {
		const s = summarizeStats([
			{ wins: 1, cpmAvg: 10 },
			{ wins: 3, cpmAvg: 2 },
		]);
		expect(s.cpmAvg).toBe(4);
	});

	it("returns null for metrics that were not requested", () => {
		expect(summarizeStats([{ day: "2026-12-08", count: 3 }])).toEqual({
			count: 3,
			wins: null,
			cpmAvg: null,
		});
	});

	it("has no average CPM without wins", () => {
		expect(summarizeStats([{ wins: 0, cpmAvg: null }]).cpmAvg).toBeNull();
		expect(summarizeStats([]).cpmAvg).toBeNull();
	});
});

describe("pageRangeLabel", () => {
	it("shows the rows of the current page", () => {
		expect(pageRangeLabel(0, 25, 15)).toBe("1–15 of 15");
		expect(pageRangeLabel(1, 25, 60)).toBe("26–50 of 60");
	});

	it("groups thousands like the counts in the table", () => {
		expect(pageRangeLabel(39, 25, 2500)).toBe("976–1,000 of 2,500");
	});

	it("says 0 of 0 for an empty table", () => {
		expect(pageRangeLabel(0, 25, 0)).toBe("0 of 0");
	});
});

describe("visibleRows", () => {
	it("drops metrics that are switched off and keeps the groups", () => {
		const rows = [{ day: "2026-12-08", count: 3, wins: 1, cpmAvg: 2 }];
		expect(visibleRows(rows, ["count"])).toEqual([
			{ day: "2026-12-08", count: 3 },
		]);
		expect(rows[0]).toHaveProperty("wins", 1);
	});

	it("returns the same rows when every metric is shown", () => {
		const rows = [{ count: 1 }];
		expect(visibleRows(rows, ["count", "wins", "cpmAvg"])).toBe(rows);
	});
});

describe("toggleMetricKey", () => {
	it("keeps the tile order whatever the click order", () => {
		expect(toggleMetricKey(["cpmAvg"], "count")).toEqual(["count", "cpmAvg"]);
		expect(toggleMetricKey(["count", "wins"], "wins")).toEqual(["count"]);
	});
});
