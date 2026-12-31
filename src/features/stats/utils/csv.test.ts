import { describe, expect, it } from "vitest";
import { tableToCsv } from "./csv";

const cell = (value: string) => tableToCsv([[value]]);

describe("tableToCsv", () => {
	it("quotes commas and quotes, leaves an unknown value empty", () => {
		expect(
			tableToCsv([
				["Event", "eCPM, USD"],
				['say "hi"', null],
			]),
		).toBe('Event,"eCPM, USD"\n"say ""hi""",');
	});

	it.each([
		["=1+1", "'=1+1"],
		["+1", "'+1"],
		["-2", "'-2"],
		["@SUM(A1)", "'@SUM(A1)"],
		["＝1+1", "'＝1+1"],
		[" =1+1", "' =1+1"],
		["\t=1+1", "' =1+1"],
		["\r=1+1", "' =1+1"],
		["\u0000=1+1", "' =1+1"],
		['=HYPERLINK("https://evil.test")', `"'=HYPERLINK(""https://evil.test"")"`],
	])("a value that starts as a formula stays text: %j", (value, expected) => {
		expect(cell(value)).toBe(expected);
	});

	// Excel splits at semicolons where the comma is the decimal separator, in Ukraine too
	it.each([
		["x;=1+1;", "x;'=1+1;"],
		["x; @SUM(A1)", "x;' @SUM(A1)"],
		["x;y;-1", "x;y;'-1"],
		['x;"=1+1&";', `"x;'""=1+1&"";"`],
	])("a formula after a semicolon stays text: %j", (value, expected) => {
		expect(cell(value)).toBe(expected);
	});

	it.each([
		["x\t=1+1", "x =1+1"],
		["x\n=1+1", "x =1+1"],
		["x\r\n=1+1", "x =1+1"],
		["a\u0000b\u007fc", "a b c"],
	])(
		"a control character does not start a cell or a line: %j",
		(value, expected) => {
			expect(cell(value)).toBe(expected);
		},
	);

	it("keeps ordinary text as it is", () => {
		for (const text of ["2026-12-29", "Зима -20%; літо", "a=b", "адаптер🙂"])
			expect(cell(text)).toBe(text);
	});
});
