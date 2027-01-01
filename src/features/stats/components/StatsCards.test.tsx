import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { PHONE_QUERY } from "@/lib/useMediaQuery";
import { StatsRequestError } from "../api";
import { useColumns } from "../hooks/useColumns";
import {
	DEFAULT_GROUP_KEYS,
	GROUP_KEYS,
	type GroupKey,
	type MetricKey,
	type StatRow,
} from "../types";
import { SORT_TEXT } from "./StatsCards";
import { StatsTable } from "./StatsTable";
import { TABLE_TEXT } from "./tableText";

const HTTP_BAD_REQUEST = 400;
const ALL_METRICS: MetricKey[] = ["count", "wins", "cpmAvg"];

type Props = {
	data: StatRow[];
	totalRows?: number;
	metrics?: MetricKey[];
	groupKeys?: readonly GroupKey[];
	pageSize?: number;
	error?: unknown;
	isLoading?: boolean;
	retrying?: boolean;
	onRetry?: () => void;
};

function Rows({
	data,
	totalRows = data.length,
	metrics = ALL_METRICS,
	groupKeys = DEFAULT_GROUP_KEYS,
	pageSize = 25,
	...rest
}: Props) {
	const { columns } = useColumns(groupKeys, metrics);
	const [pageIndex, setPageIndex] = useState(0);
	return (
		<StatsTable
			data={data}
			rowsKey=""
			totalRows={totalRows}
			columns={columns}
			selectedMetrics={metrics}
			pageSize={pageSize}
			pageIndex={pageIndex}
			onPage={setPageIndex}
			onPageSize={vi.fn()}
			{...rest}
		/>
	);
}

const row = (adapter: string, count: number, day = "2026-12-09"): StatRow => ({
	day,
	event: "bidWon",
	adapter,
	count,
});

const cards = () => screen.queryAllByRole("listitem");
/** A card as «label: value» lines, in reading order. */
const linesOf = (card: HTMLElement) =>
	within(card)
		.getAllByRole("term")
		.map(
			(term) => `${term.textContent}: ${term.nextElementSibling?.textContent}`,
		);
/** The adapter of every card, top to bottom. */
const adapters = () =>
	cards().map((card) =>
		linesOf(card)
			.find((line) => line.startsWith("Adapter: "))
			?.replace("Adapter: ", ""),
	);
const sortList = () => screen.getByRole("combobox", { name: SORT_TEXT.label });
function sortBy(name: string): void {
	const option = within(sortList()).getByRole<HTMLOptionElement>("option", {
		name,
	});
	fireEvent.change(sortList(), { target: { value: option.value } });
}

/** Whether the screen is a phone's; `turn` changes it as turning the phone does. */
let isPhone = true;
let onTurn: (() => void) | undefined;
function turn(toPhone: boolean): void {
	isPhone = toPhone;
	act(() => onTurn?.());
}

describe("Stats rows on a phone", () => {
	beforeEach(() => {
		isPhone = true;
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query === PHONE_QUERY && isPhone,
			addEventListener: (_: string, listener: () => void) => {
				onTurn = listener;
			},
			removeEventListener: () => {},
		}));
	});
	afterEach(() => vi.unstubAllGlobals());

	it("shows each row as group values, then the shown numbers, all with a name for a screen reader", () => {
		render(
			<Rows
				groupKeys={GROUP_KEYS}
				data={[
					{
						day: "2026-12-09",
						hour: "2026-12-09T12:00Z",
						event: "bidWon",
						adapter: "",
						creativeId: "cr-1",
						cpm: 2.6,
						count: 1234,
						wins: 7,
						cpmAvg: null,
					},
				]}
			/>,
		);
		expect(screen.queryByRole("table")).toBeNull();
		expect(cards()).toHaveLength(1);
		expect(linesOf(cards()[0])).toEqual([
			"Day (UTC): 9 Dec 2026",
			"Hour (UTC): 9 Dec 2026, 12:00",
			"Event: Bid won",
			"Adapter: —",
			"Creative ID: cr-1",
			"CPM: 2.60",
			"Events: 1,234",
			"Wins: 7",
			"eCPM: —",
			"Rev.: —",
		]);
	});

	it("a value speaks for itself; a price and a «—» have their name on screen", () => {
		render(
			<Rows
				groupKeys={["event", "adapter", "creativeId", "cpm"]}
				data={[{ event: "bidWon", adapter: "", creativeId: "cr-1", cpm: 2.6 }]}
			/>,
		);
		const named = within(cards()[0])
			.getAllByRole("term")
			.slice(0, 4)
			.filter((term) => !term.classList.contains("sr-only"));
		expect(named.map((term) => term.textContent)).toEqual(["Adapter", "CPM"]);
	});

	it("shows only the chosen groups and numbers, and always the revenue", () => {
		const data = [{ event: "bidWon", count: 2000, wins: 2000, cpmAvg: 1.5 }];
		render(<Rows groupKeys={["event"]} metrics={[]} data={data} />);
		expect(linesOf(cards()[0])).toEqual(["Event: Bid won", "Rev.: 3.000"]);
	});

	it("sorts the revenue from the largest", () => {
		const paid = (creativeId: string, wins: number, cpmAvg: number | null) => ({
			creativeId,
			wins,
			cpmAvg,
		});
		render(
			<Rows
				groupKeys={["creativeId"]}
				metrics={[]}
				data={[
					paid("many", 1000, 1),
					paid("none", 0, null),
					paid("dear", 10, 500),
				]}
			/>,
		);
		sortBy("Revenue, USD");
		expect(cards().map((card) => linesOf(card)[0])).toEqual([
			"Creative ID: dear",
			"Creative ID: many",
			"Creative ID: none",
		]);
	});

	it("sorts numbers from the largest, text from A, and back to the given order", () => {
		render(<Rows data={[row("beta", 5), row("Alpha", 1), row("gamma", 10)]} />);
		expect(sortList()).toHaveDisplayValue(SORT_TEXT.none);
		expect(adapters()).toEqual(["beta", "Alpha", "gamma"]);
		sortBy("Events");
		expect(sortList()).toHaveDisplayValue("Events");
		expect(adapters()).toEqual(["gamma", "beta", "Alpha"]);
		sortBy("Adapter");
		expect(adapters()).toEqual(["Alpha", "beta", "gamma"]);
		sortBy(SORT_TEXT.none);
		expect(adapters()).toEqual(["beta", "Alpha", "gamma"]);
	});

	it("sorts a CPM group from the largest price", () => {
		render(
			<Rows
				groupKeys={["cpm"]}
				metrics={["count"]}
				data={[2.6, 10, 0].map((cpm) => ({ cpm, count: 1 }))}
			/>,
		);
		sortBy("CPM, USD");
		expect(cards().map((card) => linesOf(card)[0])).toEqual([
			"CPM: 10.00",
			"CPM: 2.60",
			"CPM: 0.00",
		]);
	});

	it("sorts all loaded rows, not the page on screen, and goes to page 1", () => {
		render(
			<Rows pageSize={2} data={[row("a", 1), row("b", 2), row("c", 3)]} />,
		);
		fireEvent.click(screen.getByRole("button", { name: "Next page" }));
		expect(adapters()).toEqual(["c"]);
		sortBy("Events");
		expect(adapters()).toEqual(["c", "b"]);
	});

	describe("Next and Previous", () => {
		const data = [row("a", 1), row("b", 2), row("c", 3)];
		const press = (name: string) => {
			const button = screen.getByRole("button", { name });
			button.focus();
			fireEvent.click(button);
			return button;
		};
		const list = () => screen.getByRole("list", { name: TABLE_TEXT.rows });
		let scrolled: ReturnType<typeof vi.spyOn>;
		beforeEach(() => {
			scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
		});
		afterEach(() => scrolled.mockRestore());

		it("give the list the focus and the first new row the screen", () => {
			render(<Rows pageSize={2} data={data} />);
			expect(document.body).toHaveFocus();
			press("Next page");
			expect(adapters()).toEqual(["c"]);
			expect(list()).toHaveFocus();
			expect(scrolled.mock.contexts).toEqual([list()]);
			press("Previous page");
			expect(adapters()).toEqual(["a", "b"]);
			expect(list()).toHaveFocus();
			expect(scrolled).toHaveBeenCalledTimes(2);
		});

		it("at the end move nothing", () => {
			render(<Rows data={data} />);
			const next = press("Next page");
			expect(next).toHaveFocus();
			expect(scrolled).not.toHaveBeenCalled();
		});

		it("leave a table alone", () => {
			isPhone = false;
			render(<Rows pageSize={2} data={data} />);
			const next = press("Next page");
			expect(next).toHaveFocus();
			expect(scrolled).not.toHaveBeenCalled();
		});
	});

	it("a phone turned upright keeps the table's sort, in the list's own direction", () => {
		isPhone = false;
		render(<Rows data={[row("beta", 5), row("alpha", 1), row("gamma", 10)]} />);
		const events = within(
			screen.getByRole("columnheader", { name: /^Events/ }),
		).getByRole("button");
		fireEvent.click(events);
		fireEvent.click(events);
		expect(
			screen.getByRole("columnheader", { name: /^Events/ }),
		).toHaveAttribute("aria-sort", "ascending");
		turn(true);
		expect(screen.queryByRole("table")).toBeNull();
		expect(sortList()).toHaveDisplayValue("Events");
		// The list says only the column: smallest first would contradict it
		expect(adapters()).toEqual(["gamma", "beta", "alpha"]);
		turn(false);
		expect(
			screen.getByRole("columnheader", { name: /^Events/ }),
		).toHaveAttribute("aria-sort", "descending");
	});

	it("above 1,000 rows offers no order it cannot give, and says why", () => {
		const data = [row("beta", 1), row("alpha", 2)];
		const { rerender } = render(<Rows data={data} />);
		sortBy("Events");
		rerender(<Rows data={data} totalRows={1001} />);
		expect(sortList()).toHaveAttribute("aria-disabled", "true");
		expect(sortList()).toHaveAccessibleDescription(TABLE_TEXT.tooManyToSort);
		expect(within(sortList()).getAllByRole("option")).toHaveLength(1);
		expect(adapters()).toEqual(["beta", "alpha"]);
	});

	it("says loading, error with Try again, and no data in place of the cards", () => {
		const onRetry = vi.fn();
		const old = [row("a", 1)];
		const { rerender } = render(<Rows data={old} isLoading />);
		expect(screen.getByText(TABLE_TEXT.loading)).toBeVisible();
		expect(cards()).toHaveLength(0);

		const failed = new StatsRequestError(HTTP_BAD_REQUEST);
		// A failed refetch keeps the old rows in `data`; they must not show under the error
		rerender(<Rows data={old} error={failed} onRetry={onRetry} />);
		expect(cards()).toHaveLength(0);
		const button = screen.getByRole("button", {
			name: LOAD_ERROR_TEXT.retry,
		});
		button.focus();
		fireEvent.click(button);
		expect(onRetry).toHaveBeenCalledTimes(1);
		rerender(<Rows data={old} error={failed} onRetry={onRetry} retrying />);
		expect(screen.getByRole("alert")).toHaveTextContent(
			LOAD_ERROR_TEXT.retrying,
		);
		expect(button).toHaveFocus();
		fireEvent.click(button);
		expect(onRetry).toHaveBeenCalledTimes(1);

		rerender(<Rows data={[]} />);
		expect(screen.getByText(TABLE_TEXT.empty)).toBeVisible();
	});
});
