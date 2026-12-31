import { describe, expect, it } from "vitest";
import { statsAnswer } from "@/test/statsAnswer";
import { REVENUE } from "../constants/metrics";
import { revenueOf } from "./revenue";

describe("revenueOf", () => {
	it("is what the wins cost at their average price per thousand", () => {
		expect(revenueOf({ wins: 2000, cpmAvg: 1.5 })).toBe(3);
		expect(revenueOf({ wins: 1, cpmAvg: 1 })).toBe(0.001);
	});

	it("without wins is 0, not unknown", () => {
		expect(revenueOf({ wins: 0, cpmAvg: null })).toBe(0);
	});

	it("is unknown before the first answer", () => {
		expect(revenueOf({})).toBeNull();
	});

	it("the revenue of the totals is the sum of the rows, before rounding", () => {
		const rows = [
			{ wins: 1, cpmAvg: 0.4 },
			{ wins: 1, cpmAvg: 0.4 },
			{ wins: 3, cpmAvg: 2.35 },
			{ wins: 0, cpmAvg: null },
		];
		// 0.0004 + 0.0004 + 0.00705: rounded first, the rows would give 0.007
		const sum = rows.reduce((total, row) => total + (revenueOf(row) ?? 0), 0);
		expect(REVENUE.fmt(sum)).toBe("0.008");
		expect(revenueOf(statsAnswer(rows).totals)).toBeCloseTo(sum, 10);
	});
});

describe("REVENUE", () => {
	it("shows a dash when it is not known", () => {
		expect(REVENUE.fmt(null)).toBe("—");
	});

	it.each([
		[3, "3.000", "3.000"],
		[0, "0.000", "0.000"],
		[1234.5, "1,234.500", "1,234.500"],
		[9999.999, "9,999.999", "9,999.999"],
		[10_000, "10,000.000", "10,000"],
		[999_998.4, "999,998.400", "999,998"],
		[999_999.6, "999,999.600", "1M"],
		[2_147_461.5, "2,147,461.500", "2.1M"],
	])("%s is %s in the table and %s in the tile", (value, full, short) => {
		expect(REVENUE.fmt(value)).toBe(full);
		expect(REVENUE.short(value)).toBe(short);
	});
});
