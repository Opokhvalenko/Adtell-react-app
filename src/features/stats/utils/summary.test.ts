import { describe, expect, it } from "vitest";
import { pageRangeLabel, toggleMetricKey } from "./summary";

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

describe("toggleMetricKey", () => {
	it("keeps the tile order whatever the click order", () => {
		expect(toggleMetricKey(["cpmAvg"], "count")).toEqual(["count", "cpmAvg"]);
		expect(toggleMetricKey(["count", "wins"], "wins")).toEqual(["count"]);
	});
});
