import { describe, expect, it } from "vitest";
import type { StatsDays } from "../api";
import { TILE_TEXT } from "../components/tileText";
import type { StatsBlock, StatsFilters } from "../types";
import { auctionTotal } from "./auctions";

const RANGE = { from: "2026-12-29", to: "2026-12-31" };
const days = (changed: Partial<StatsDays> = {}): StatsDays => ({
	...RANGE,
	filters: {},
	isComplete: true,
	rows: [
		{ day: "2026-12-29", event: "auctionInit", count: 50 },
		{ day: "2026-12-29", event: "auctionEnd", count: 48 },
		{ day: "2026-12-31", event: "auctionInit", count: 7 },
		{ day: "2026-12-31", event: null, count: 1 },
	],
	...changed,
});
const block = (changed: Partial<StatsBlock> = {}): StatsBlock => ({
	...RANGE,
	rows: [],
	totalRows: 0,
	totals: {},
	groupBy: "day",
	filters: {},
	block: 1,
	...changed,
});
const NOT_KNOWN = { value: null, hint: null };

describe("auctionTotal", () => {
	it("counts the started auctions of every day, as Advertise does", () => {
		expect(auctionTotal(days(), block())).toEqual({ value: 57, hint: null });
	});

	it("a range without auctions has 0, which is known", () => {
		expect(auctionTotal(days({ rows: [] }), block())).toEqual({
			value: 0,
			hint: null,
		});
	});

	it.each<StatsFilters>([
		{ event: "auctionInit" },
		{ adapter: "prebid" },
		{ creativeId: "a1" },
		{ cpmMin: 0 },
		{ cpmMax: 5 },
	])("with the filter %o it is not known, and says why", (filters) => {
		expect(auctionTotal(days({ filters }), block({ filters }))).toEqual({
			value: null,
			hint: TILE_TEXT.noFiltersOnly,
		});
	});

	it("filters taken away one by one leave empty keys, which are no filter", () => {
		const filters = { event: undefined, cpmMin: undefined };
		expect(auctionTotal(days({ filters }), block({ filters })).value).toBe(57);
	});

	it("rows cut at the limit are no total", () => {
		expect(auctionTotal(days({ isComplete: false }), block())).toEqual({
			value: null,
			hint: TILE_TEXT.fewerDays,
		});
	});

	it.each([
		["the cards load", days(), undefined],
		["the chart loads or failed", undefined, block()],
		["the chart has other dates", days({ from: "2026-12-30" }), block()],
		["the chart ends on another day", days({ to: "2026-12-30" }), block()],
		["the chart is still filtered", days({ filters: { event: "x" } }), block()],
	])("while %s it is not known", (_case, chart, cards) => {
		expect(auctionTotal(chart, cards)).toEqual(NOT_KNOWN);
	});
});
