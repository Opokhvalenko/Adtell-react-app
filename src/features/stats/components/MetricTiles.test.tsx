import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StatsTotals } from "../types";
import { FILTER_TEXT } from "./filterText";
import { MetricTiles, tileHint } from "./MetricTiles";
import { TILE_TEXT } from "./tileText";

const TOTALS: StatsTotals = { count: 9000, bids: 1234, wins: 56, cpmAvg: 1.5 };
const NO_WINS: StatsTotals = { count: 3, bids: 2, wins: 0, cpmAvg: null };
const NO_EVENTS: StatsTotals = { count: 0, bids: 0, wins: 0, cpmAvg: null };

const show = (props: Partial<Parameters<typeof MetricTiles>[0]> = {}) =>
	render(
		<MetricTiles
			totals={TOTALS}
			auctions={{ value: 40, hint: null }}
			filters={{}}
			allDeleted={false}
			{...props}
		/>,
	);
const list = () => screen.getByRole("list", { name: TILE_TEXT.list });
/** Label, number and hint of every card. */
const cards = () =>
	within(list())
		.getAllByRole("listitem")
		.map((li) => Array.from(li.children, (part) => part.textContent));

describe("MetricTiles", () => {
	it("shows five totals, and none of them is a control", () => {
		show();
		expect(cards()).toEqual([
			["Auctions", "40", ""],
			["Bids", "1,234", ""],
			["Wins", "56", ""],
			["eCPM, USD", "1.50", ""],
			["Revenue, USD", "0.084", ""],
		]);
		expect(within(list()).queryByRole("button")).toBeNull();
	});

	it("shortens a total too long for a phone's card", () => {
		show({
			totals: { count: 1, bids: 2_147_483_647, wins: 999_999, cpmAvg: 1000 },
			auctions: { value: 2_147_483_647, hint: null },
		});
		expect(cards().map(([, value]) => value)).toEqual([
			"2.1B",
			"2.1B",
			"999,999",
			"1000.00",
			"999,999",
		]);
	});

	it("while the numbers load and after an error: dashes and no reason", () => {
		show({ totals: undefined, auctions: { value: null, hint: null } });
		expect(cards().map(([, ...rest]) => rest)).toEqual(
			Array(5).fill(["—", ""]),
		);
	});

	it("explains empty numbers instead of a bare 0 or dash", () => {
		show({ totals: NO_WINS, auctions: { value: 0, hint: null } });
		expect(cards()).toEqual([
			["Auctions", "0", TILE_TEXT.noAuctions],
			["Bids", "2", ""],
			["Wins", "0", TILE_TEXT.noWins],
			["eCPM, USD", "—", TILE_TEXT.noWins],
			["Revenue, USD", "0.000", TILE_TEXT.noWins],
		]);
	});

	it("without events every card gives that reason, Auctions too", () => {
		show({
			totals: NO_EVENTS,
			filters: { adapter: "adtell" },
			auctions: { value: null, hint: TILE_TEXT.noFiltersOnly },
		});
		expect(cards().map(([, , hint]) => hint)).toEqual(
			Array(5).fill(FILTER_TEXT.noMatch),
		);
	});

	it("the reason of an unknown number of auctions is shown", () => {
		show({ auctions: { value: null, hint: TILE_TEXT.noFiltersOnly } });
		expect(cards()[0]).toEqual(["Auctions", "—", TILE_TEXT.noFiltersOnly]);
	});
});

describe("tileHint", () => {
	const range = { filters: {}, allDeleted: false };

	it.each([
		["no bids are known with an event filter", null, TILE_TEXT.noEventFilter],
		["fewer bids than wins", 55, TILE_TEXT.bidsLost],
		["as many bids as wins", 56, null],
		["a bid for every win and more", 57, null],
	])("Bids: %s", (_case, bids, hint) => {
		expect(tileHint("bids", { ...TOTALS, bids }, range)).toBe(hint);
	});

	it("Bids: none and no wins", () => {
		expect(tileHint("bids", { ...NO_WINS, bids: 0 }, range)).toBe(
			TILE_TEXT.noBids,
		);
	});

	it("no events: deleted days first, then the filters", () => {
		const filters = { event: "bidWon" };
		const none = { ...NO_EVENTS, bids: null };
		expect(tileHint("wins", none, range)).toBe(TILE_TEXT.noEvents);
		expect(tileHint("bids", none, { ...range, filters })).toBe(
			FILTER_TEXT.noMatch,
		);
		expect(tileHint("bids", none, { filters, allDeleted: true })).toBe(
			TILE_TEXT.deleted,
		);
	});
});
