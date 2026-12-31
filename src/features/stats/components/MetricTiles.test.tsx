import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { METRICS } from "../constants/metrics";
import { FILTER_TEXT } from "./filterText";
import { emptyHint, MetricTiles, TILE_TEXT } from "./MetricTiles";

const SUMMARY = { count: 1234, wins: 56, cpmAvg: 1.5 };

describe("MetricTiles", () => {
	it("shows totals for every metric and marks which ones are in the table", () => {
		render(
			<MetricTiles
				meta={METRICS}
				summary={SUMMARY}
				selected={["count", "cpmAvg"]}
				toggle={() => {}}
			/>,
		);
		const events = screen.getByRole("button", { name: /Events/ });
		const wins = screen.getByRole("button", { name: /Wins/ });
		expect(events).toHaveAttribute("aria-pressed", "true");
		expect(events).toHaveTextContent("1,234");
		expect(events).toHaveTextContent(TILE_TEXT.shown);
		expect(wins).toHaveAttribute("aria-pressed", "false");
		expect(wins).toHaveTextContent("56");
		expect(wins).toHaveTextContent(TILE_TEXT.hidden);
		// Not by colour alone: the same check mark as a pressed Group by button
		expect(events.querySelector("svg")).not.toBeNull();
		expect(wins.querySelector("svg")).toBeNull();
		expect(screen.getByRole("button", { name: /eCPM/ })).toHaveTextContent(
			"1.50",
		);
	});

	it("shortens a total too long for a phone's tile", () => {
		render(
			<MetricTiles
				meta={METRICS}
				summary={{ count: 2_147_483_647, wins: 999_999, cpmAvg: 1000 }}
				selected={["count"]}
				toggle={() => {}}
			/>,
		);
		const tile = (name: RegExp) => screen.getByRole("button", { name });
		expect(tile(/Events/)).toHaveTextContent("2.1B");
		expect(tile(/Wins/)).toHaveTextContent("999,999");
		expect(tile(/eCPM/)).toHaveTextContent("1000.00");
	});

	it("toggles its metric on click", () => {
		const toggle = vi.fn();
		render(
			<MetricTiles
				meta={METRICS}
				summary={SUMMARY}
				selected={["count"]}
				toggle={toggle}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /Wins/ }));
		expect(toggle).toHaveBeenCalledWith("wins");
	});

	it("shows a dash for a metric without data", () => {
		render(
			<MetricTiles
				meta={METRICS}
				summary={{ count: 3, wins: 0, cpmAvg: null }}
				selected={["count", "wins", "cpmAvg"]}
				toggle={() => {}}
			/>,
		);
		expect(screen.getByRole("button", { name: /eCPM/ })).toHaveTextContent("—");
	});

	it("shows dashes while the numbers load", () => {
		render(
			<MetricTiles
				meta={METRICS}
				summary={SUMMARY}
				selected={["count"]}
				toggle={() => {}}
				isLoading
			/>,
		);
		expect(screen.getByRole("button", { name: /Events/ })).toHaveTextContent(
			"—",
		);
	});

	it("explains empty numbers instead of a bare 0 or dash", () => {
		render(
			<MetricTiles
				meta={METRICS}
				summary={{ count: 3, wins: 0, cpmAvg: null }}
				selected={["count"]}
				toggle={() => {}}
			/>,
		);
		expect(screen.getByRole("button", { name: /Wins/ })).toHaveTextContent(
			TILE_TEXT.noWins,
		);
		expect(
			screen.getByRole("button", { name: /Events/ }),
		).not.toHaveTextContent(TILE_TEXT.noWins);
	});
});

describe("the revenue tile", () => {
	const tile = () => screen.getByText("Revenue, USD").parentElement;
	const show = (props: Partial<Parameters<typeof MetricTiles>[0]> = {}) =>
		render(
			<MetricTiles
				meta={METRICS}
				summary={{ count: 5000, wins: 2000, cpmAvg: 1.5 }}
				selected={[]}
				toggle={() => {}}
				{...props}
			/>,
		);

	it("shows what the wins cost and is not a switch", () => {
		show();
		expect(tile()).toHaveTextContent("3.000");
		expect(tile()).toHaveTextContent(TILE_TEXT.always);
		expect(screen.queryByRole("button", { name: /Revenue/ })).toBeNull();
	});

	it("without wins is 0.000 and says why", () => {
		show({ summary: { count: 3, wins: 0, cpmAvg: null } });
		expect(tile()).toHaveTextContent("0.000");
		expect(tile()).toHaveTextContent(TILE_TEXT.noWins);
	});

	it.each([{ isLoading: true }, { isError: true }])(
		"a dash and no reason with %o",
		(state) => {
			show({ ...state, summary: { count: 0, wins: 0, cpmAvg: null } });
			expect(tile()).toHaveTextContent(`Revenue, USD—${TILE_TEXT.always}`);
		},
	);
});

describe("emptyHint", () => {
	it.each([
		["count", { count: 0, wins: 0, cpmAvg: null }, TILE_TEXT.noEvents],
		["wins", { count: 0, wins: 0, cpmAvg: null }, TILE_TEXT.noEvents],
		["count", { count: 5, wins: 0, cpmAvg: null }, null],
		["wins", { count: 5, wins: 0, cpmAvg: null }, TILE_TEXT.noWins],
		["cpmAvg", { count: 5, wins: 0, cpmAvg: null }, TILE_TEXT.noWins],
		["wins", { count: 5, wins: 2, cpmAvg: 1 }, null],
		["wins", {}, null],
	] as const)("%s with %o → %s", (key, summary, hint) => {
		expect(emptyHint(key, summary)).toBe(hint);
	});

	it("no events: deleted days first, then the filters", () => {
		const none = { count: 0, wins: 0, cpmAvg: null };
		expect(emptyHint("count", none, { filtered: true })).toBe(
			FILTER_TEXT.noMatch,
		);
		expect(emptyHint("count", none, { filtered: true, allDeleted: true })).toBe(
			TILE_TEXT.deleted,
		);
	});
});

describe("MetricTiles when the request failed", () => {
	it("shows dashes and no «No events» hint", () => {
		render(
			<MetricTiles
				meta={METRICS}
				summary={{ count: 0, wins: 0, cpmAvg: null }}
				selected={["count"]}
				toggle={() => {}}
				isError
			/>,
		);
		const events = screen.getByRole("button", { name: /Events/ });
		expect(events).toHaveTextContent("—");
		expect(screen.queryByText(TILE_TEXT.noEvents)).toBeNull();
	});
});
