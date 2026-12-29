import { describe, expect, it } from "vitest";
import { CPM_FILTER_TEXT, readCpmRange } from "./cpmFilter";

describe("readCpmRange", () => {
	it.each([
		["", "", {}],
		["  ", "\t", {}],
		["0", "", { cpmMin: 0 }],
		["", "1000", { cpmMax: 1000 }],
		["2.6", "2.6", { cpmMin: 2.6, cpmMax: 2.6 }],
		[" 1 ", "2.60", { cpmMin: 1, cpmMax: 2.6 }],
		// The number keyboard of many phones has only a comma
		["0,05", "2,6", { cpmMin: 0.05, cpmMax: 2.6 }],
		[".5", ",75", { cpmMin: 0.5, cpmMax: 0.75 }],
		// Compared as numbers, not as text
		["9", "10", { cpmMin: 9, cpmMax: 10 }],
	])("reads %j to %j", (from, to, filter) => {
		expect(readCpmRange(from, to)).toEqual({ filter });
	});

	it.each([
		"-1",
		"1001",
		"1000.01",
		"2.605",
		"1,000",
		"abc",
		"1e2",
		"Infinity",
		"0x10",
		"1 2",
		"2.",
		".",
		"٢",
	])("refuses %j in either field and marks only that field", (text) => {
		expect(readCpmRange(text, "5")).toEqual({
			error: CPM_FILTER_TEXT.notAPrice(["from"]),
			wrong: ["from"],
		});
		expect(readCpmRange("", text)).toEqual({
			error: CPM_FILTER_TEXT.notAPrice(["to"]),
			wrong: ["to"],
		});
	});

	it("names the wrong field, so it is not told by colour alone", () => {
		expect(CPM_FILTER_TEXT.notAPrice(["to"])).toBe(
			"Not applied: «CPM to» must be 0 to 1,000 with at most two decimals.",
		);
	});

	it("marks both fields when both are wrong or «from» is above «to»", () => {
		expect(readCpmRange("a", "b")).toEqual({
			error: CPM_FILTER_TEXT.notAPrice(["from", "to"]),
			wrong: ["from", "to"],
		});
		expect(readCpmRange("2.61", "2.6")).toEqual({
			error: CPM_FILTER_TEXT.fromAboveTo,
			wrong: ["from", "to"],
		});
	});
});
