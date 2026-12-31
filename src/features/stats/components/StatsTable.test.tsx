import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import { HTTP_TOO_MANY, HTTP_UNAUTHORIZED } from "@/lib/requestError";
import { useAuth } from "@/store/auth";
import { StatsRequestError } from "../api";
import { useColumns } from "../hooks/useColumns";
import {
	DEFAULT_GROUP_KEYS,
	type GroupKey,
	type MetricKey,
	type StatRow,
} from "../types";
import { StatsTable } from "./StatsTable";
import { PAGER_TEXT } from "./TablePager";
import { TABLE_TEXT } from "./tableText";

const DEFAULT_PAGE_SIZE = 25;

const METRICS_SHOWN: MetricKey[] = ["count", "wins"];
/** Column order of `useColumns`: day, event, adapter, then the selected metrics. */
const ADAPTER_COLUMN = 2;

function Table({
	data,
	metrics = METRICS_SHOWN,
	groupKeys = DEFAULT_GROUP_KEYS,
	error,
	onRetry,
	retrying,
	isLoading,
	rowsKey = "",
}: {
	data: StatRow[];
	metrics?: MetricKey[];
	groupKeys?: readonly GroupKey[];
	error?: unknown;
	onRetry?: () => void;
	retrying?: boolean;
	isLoading?: boolean;
	rowsKey?: string;
}) {
	const { columns } = useColumns(groupKeys, metrics);
	const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
	const [pageIndex, setPageIndex] = useState(0);
	return (
		<StatsTable
			data={data}
			totalRows={data.length}
			columns={columns}
			selectedMetrics={metrics}
			error={error}
			onRetry={onRetry}
			retrying={retrying}
			isLoading={isLoading}
			rowsKey={rowsKey}
			pageSize={pageSize}
			pageIndex={pageIndex}
			onPage={setPageIndex}
			onPageSize={setPageSize}
		/>
	);
}

/** One column's cell text in every body row, top to bottom. */
function columnText(index: number): string[] {
	return bodyRows().map(
		(r) => within(r).getAllByRole("cell")[index].textContent ?? "",
	);
}

const EVENT_COLUMN = 1;
const DAY_COLUMN = 0;

function bodyRows(): HTMLElement[] {
	const [, body] = within(screen.getByRole("table")).getAllByRole("rowgroup");
	return within(body).getAllByRole("row");
}

/** The adapter cell of every body row, top to bottom. */
function adapterOrder(): string[] {
	return bodyRows().map(
		(r) => within(r).getAllByRole("cell")[ADAPTER_COLUMN].textContent ?? "",
	);
}

function header(name: string): HTMLElement {
	// "Event" must not match "Events"
	return screen.getByRole("columnheader", {
		name: new RegExp(`^${name}(?![a-z])`, "i"),
	});
}

// Two ties on purpose: the order inside a tie must be the input order in both directions
const ROWS: StatRow[] = [
	{ day: "2026-12-09", event: "bidWon", adapter: "a-first-5", count: 5 },
	{ day: "2026-12-09", event: "bidWon", adapter: "b-ten", count: 10 },
	{ day: "2026-12-09", event: "bidWon", adapter: "c-second-5", count: 5 },
	{ day: "2026-12-09", event: "bidWon", adapter: "d-first-1", count: 1 },
	{ day: "2026-12-09", event: "bidWon", adapter: "e-second-1", count: 1 },
];

describe("StatsTable", () => {
	it("keeps the input order until a column is sorted", () => {
		render(<Table data={ROWS} />);
		expect(adapterOrder()).toEqual(ROWS.map((r) => r.adapter));
		expect(header("Events")).toHaveAttribute("aria-sort", "none");
	});

	it("sorts a number column largest first, then smallest first; ties keep input order", () => {
		render(<Table data={ROWS} />);
		const sortButton = within(header("Events")).getByRole("button");

		fireEvent.click(sortButton);
		expect(header("Events")).toHaveAttribute("aria-sort", "descending");
		expect(adapterOrder()).toEqual([
			"b-ten",
			"a-first-5",
			"c-second-5",
			"d-first-1",
			"e-second-1",
		]);

		fireEvent.click(sortButton);
		expect(header("Events")).toHaveAttribute("aria-sort", "ascending");
		expect(adapterOrder()).toEqual([
			"d-first-1",
			"e-second-1",
			"a-first-5",
			"c-second-5",
			"b-ten",
		]);
	});

	it("formats missing metrics as before: 0 for counts, a dash for eCPM", () => {
		render(
			<Table
				data={[
					{ day: "2026-12-09", event: "bidWon", adapter: "none", cpmAvg: null },
					{
						day: "2026-12-09",
						event: "bidWon",
						adapter: "some",
						count: 3,
						cpmAvg: 1.5,
					},
				]}
				metrics={["count", "cpmAvg"]}
			/>,
		);
		const cells = bodyRows().map((r) =>
			within(r)
				.getAllByRole("cell")
				.slice(ADAPTER_COLUMN)
				.map((c) => c.textContent),
		);
		expect(cells).toEqual([
			["none", "0", "—", "—"],
			["some", "3", "1.50", "—"],
		]);
	});

	it("groups counts with a comma whatever the system language", () => {
		render(
			<Table
				data={[
					{
						day: "2026-12-09",
						event: "bidWon",
						adapter: "big",
						count: 1234,
						wins: 1_500_000,
					},
				]}
			/>,
		);
		const [row] = bodyRows();
		const counts = within(row)
			.getAllByRole("cell")
			.slice(ADAPTER_COLUMN + 1, -1)
			.map((c) => c.textContent);
		expect(counts).toEqual(["1,234", "1,500,000"]);
	});

	it("renders unicode values as text", () => {
		const name = "Ünïcødé 广告 🚀 <b>x</b>";
		render(<Table data={[{ day: "2026-12-09", event: name, count: 1 }]} />);
		const [row] = bodyRows();
		expect(within(row).getByText(name)).toBeVisible();
		expect(row.querySelector("b")).toBeNull();
	});

	it("shows the empty state with no rows and a disabled pager", () => {
		render(<Table data={[]} />);
		expect(within(bodyRows()[0]).getByText("No data")).toBeVisible();
		expect(
			screen.getByRole("button", { name: "Previous page" }),
		).toBeDisabled();
		expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
	});

	it("shows a message and a Try again button on an error", () => {
		const onRetry = vi.fn();
		render(<Table data={[]} error={new Error("x")} onRetry={onRetry} />);
		const alert = screen.getByRole("alert");
		fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
		expect(onRetry).toHaveBeenCalledTimes(1);
	});
});

const HTTP_UNAVAILABLE = 503;

describe("StatsTable on an expired session", () => {
	beforeEach(() => {
		useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
	});

	it("offers Sign in in place of Try again, which ends the session and retries nothing", () => {
		const onRetry = vi.fn();
		render(
			<Table
				data={[]}
				error={new StatsRequestError(HTTP_UNAUTHORIZED)}
				onRetry={onRetry}
			/>,
		);
		const alert = screen.getByRole("alert");
		expect(
			within(alert).queryByRole("button", { name: "Try again" }),
		).toBeNull();
		fireEvent.click(
			within(alert).getByRole("button", { name: NAV_TEXT.signIn }),
		);
		expect(useAuth.getState().isLoggedIn).toBe(false);
		expect(onRetry).not.toHaveBeenCalled();
	});

	it("offers Sign in even when the page passes no retry", () => {
		render(
			<Table data={[]} error={new StatsRequestError(HTTP_UNAUTHORIZED)} />,
		);
		expect(
			within(screen.getByRole("alert")).getByRole("button", {
				name: NAV_TEXT.signIn,
			}),
		).toBeVisible();
	});

	it.each([HTTP_TOO_MANY, HTTP_UNAVAILABLE])(
		"a %i keeps Try again and has no Sign in",
		(status) => {
			render(
				<Table
					data={[]}
					error={new StatsRequestError(status)}
					onRetry={vi.fn()}
				/>,
			);
			const alert = screen.getByRole("alert");
			expect(
				within(alert).getByRole("button", { name: "Try again" }),
			).toBeVisible();
			expect(
				within(alert).queryByRole("button", { name: NAV_TEXT.signIn }),
			).toBeNull();
		},
	);
});

// More rows than one page, so the footer has a page 2 (and fewer than the 50 option)
const SECOND_PAGE_ROWS = 8;
const ROW_COUNT = DEFAULT_PAGE_SIZE + SECOND_PAGE_ROWS;
const MANY_ROWS: StatRow[] = Array.from({ length: ROW_COUNT }, (_, i) => ({
	day: "2026-12-09",
	event: "bidWon",
	adapter: `ad-${i}`,
	count: i,
}));
const FIRST_PAGE = `1–${DEFAULT_PAGE_SIZE} of ${ROW_COUNT}`;
const SECOND_PAGE = `${DEFAULT_PAGE_SIZE + 1}–${ROW_COUNT} of ${ROW_COUNT}`;
const NO_PAGE = "0 of 0";
const FAILED = new StatsRequestError(HTTP_UNAVAILABLE);

function previousButton(): HTMLElement {
	return screen.getByRole("button", { name: "Previous page" });
}

function nextButton(): HTMLElement {
	return screen.getByRole("button", { name: "Next page" });
}

/** Footer says «0 of 0» and neither button moves through rows nobody sees. */
function expectNoPage(): void {
	expect(screen.getByText(NO_PAGE, { exact: true })).toBeVisible();
	// Not `disabled` on a button that was pressed before the error: it keeps the focus
	expect(previousButton()).toHaveAttribute("aria-disabled", "true");
	expect(nextButton()).toHaveAttribute("aria-disabled", "true");
}

// The query keeps the old rows when a refetch fails; the table shows only its error row then
describe("StatsTable footer under the error row", () => {
	beforeEach(() => {
		useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
	});

	it("an error over kept rows: «0 of 0», Previous and Next off", () => {
		render(<Table data={MANY_ROWS} error={FAILED} onRetry={vi.fn()} />);
		expect(screen.getByRole("alert")).toBeVisible();
		expectNoPage();
	});

	it("an expired session over kept rows: the same", () => {
		render(
			<Table
				data={MANY_ROWS}
				error={new StatsRequestError(HTTP_UNAUTHORIZED)}
			/>,
		);
		expectNoPage();
	});

	it("«Trying again…» over kept rows: the same", () => {
		render(
			<Table data={MANY_ROWS} error={FAILED} onRetry={vi.fn()} retrying />,
		);
		expect(screen.getByRole("alert")).toHaveTextContent(TABLE_TEXT.retrying);
		expectNoPage();
	});

	it("the same rows back after the error: the count and Next come back", () => {
		const { rerender } = render(
			<Table data={MANY_ROWS} error={FAILED} onRetry={vi.fn()} />,
		);
		rerender(<Table data={MANY_ROWS} />);
		expect(screen.getByText(FIRST_PAGE, { exact: true })).toBeVisible();
		expect(previousButton()).toBeDisabled();
		expect(nextButton()).toBeEnabled();
	});

	it("page 2, an error, then the same rows: back on page 2", () => {
		const { rerender } = render(<Table data={MANY_ROWS} />);
		fireEvent.click(nextButton());
		expect(screen.getByText(SECOND_PAGE, { exact: true })).toBeVisible();
		rerender(<Table data={MANY_ROWS} error={FAILED} onRetry={vi.fn()} />);
		expectNoPage();
		rerender(<Table data={MANY_ROWS} />);
		expect(screen.getByText(SECOND_PAGE, { exact: true })).toBeVisible();
		expect(previousButton()).toBeEnabled();
	});

	it("a first-load error with no rows: «0 of 0», both off", () => {
		render(<Table data={[]} error={FAILED} onRetry={vi.fn()} />);
		expectNoPage();
	});

	it("no rows and no error: the empty row, «0 of 0», both off", () => {
		render(<Table data={[]} />);
		expect(screen.getByText(TABLE_TEXT.empty)).toBeVisible();
		expectNoPage();
	});

	it("loading, also with an old error: «0 of 0», both off", () => {
		const { rerender } = render(<Table data={[]} isLoading />);
		expectNoPage();
		rerender(<Table data={[]} isLoading error={FAILED} />);
		expect(screen.getByText(TABLE_TEXT.loading)).toBeVisible();
		expectNoPage();
	});

	it("Rows per page still works under the error and moves nothing", () => {
		const { rerender } = render(
			<Table data={MANY_ROWS} error={FAILED} onRetry={vi.fn()} />,
		);
		const select = screen.getByRole("combobox", { name: PAGER_TEXT.rows });
		expect(select).toBeEnabled();
		fireEvent.change(select, { target: { value: "50" } });
		expectNoPage();
		rerender(<Table data={MANY_ROWS} />);
		expect(
			screen.getByText(`1–${ROW_COUNT} of ${ROW_COUNT}`, { exact: true }),
		).toBeVisible();
	});
});

// Sample rows from the plan (§3): known, unknown, prototype and empty names, a day that does not exist
const NAMED_ROWS: StatRow[] = [
	{ day: "2026-12-13", event: "auctionInit", adapter: "prebid", count: 120 },
	{ day: "2026-12-13", event: "bidWon", adapter: "adtell", count: 12 },
	{ day: "2026-12-13", event: "pageLoad", adapter: "", count: 300 },
	{ day: "2026-12-14", event: "futureEvent", adapter: "prebid", count: 3 },
	{ day: "2026-12-14", event: "__proto__", adapter: "prebid", count: 1 },
	{ day: "2026-02-30", event: "noBid", adapter: "prebid", count: 2 },
];

describe("StatsTable names and dates", () => {
	it("shows event and adapter names in words, the raw name in the tooltip", () => {
		render(<Table data={NAMED_ROWS} />);
		expect(columnText(EVENT_COLUMN)).toEqual([
			"Auction started",
			"Bid won",
			"Page view",
			"futureEvent",
			"__proto__",
			"No bid",
		]);
		expect(columnText(ADAPTER_COLUMN)).toEqual([
			"Prebid",
			"AdTell ad",
			"—",
			"Prebid",
			"Prebid",
			"Prebid",
		]);
		expect(screen.getByText("Bid won")).toHaveAttribute("title", "bidWon");
		// The same text needs no tooltip; neither does a dash
		expect(screen.getByText("futureEvent")).not.toHaveAttribute("title");
		const [, , pageView] = bodyRows();
		const dash = within(pageView).getAllByRole("cell")[ADAPTER_COLUMN];
		expect(within(dash).getByText("—")).not.toHaveAttribute("title");
	});

	it("shows days as 13 Dec 2026, a day that does not exist as it is, an empty day as a dash", () => {
		render(
			<Table
				data={[...NAMED_ROWS, { event: "bidWon", count: 1 }]}
				groupKeys={["day", "event"]}
			/>,
		);
		expect(columnText(DAY_COLUMN)).toEqual([
			"13 Dec 2026",
			"13 Dec 2026",
			"13 Dec 2026",
			"14 Dec 2026",
			"14 Dec 2026",
			"2026-02-30",
			"—",
		]);
	});

	it("shows only the grouped columns", () => {
		render(
			<Table
				data={[{ event: "bidderDone", count: 9 }]}
				groupKeys={["event"]}
			/>,
		);
		const names = screen.getAllByRole("columnheader").map((h) => h.textContent);
		expect(names).toEqual(["Event", "Events", "Wins", "Revenue, USD"]);
		expect(columnText(0)).toEqual(["Bidder finished"]);
	});

	it("sorts events by their label, empty first ascending", () => {
		render(
			<Table
				data={[
					{ event: "setTargeting", count: 1 },
					{ event: "", count: 1 },
					{ event: "adRenderSucceeded", count: 1 },
					{ event: "auctionEnd", count: 1 },
					// By raw name bidRequested comes first; by label "Bid received" does
					{ event: "bidRequested", count: 1 },
					{ event: "bidResponse", count: 1 },
				]}
				groupKeys={["event"]}
			/>,
		);
		fireEvent.click(within(header("Event")).getByRole("button"));
		expect(header("Event")).toHaveAttribute("aria-sort", "ascending");
		expect(columnText(0)).toEqual([
			"—",
			"Ad shown",
			"Auction ended",
			"Bid received",
			"Bid requested",
			"Targeting set",
		]);
		fireEvent.click(within(header("Event")).getByRole("button"));
		expect(columnText(0)).toEqual([
			"Targeting set",
			"Bid requested",
			"Bid received",
			"Auction ended",
			"Ad shown",
			"—",
		]);
	});

	it("sorts adapters by their label; ties keep the input order", () => {
		render(
			<Table
				data={[
					{ adapter: "prebid", count: 1 },
					{ adapter: "adtell", count: 2 },
					{ adapter: "", count: 3 },
					{ adapter: "prebid", count: 4 },
				]}
				groupKeys={["adapter"]}
			/>,
		);
		fireEvent.click(within(header("Adapter")).getByRole("button"));
		expect(columnText(0)).toEqual(["—", "AdTell ad", "Prebid", "Prebid"]);
		expect(columnText(1)).toEqual(["3", "2", "1", "4"]);
	});

	it("sorts days by date, not by their label", () => {
		render(
			<Table
				data={[
					{ day: "2026-12-09", count: 1 },
					{ day: "2027-01-01", count: 2 },
					{ day: "2026-12-10", count: 3 },
				]}
				groupKeys={["day"]}
			/>,
		);
		fireEvent.click(within(header("Day")).getByRole("button"));
		expect(header("Day")).toHaveAttribute("aria-sort", "ascending");
		expect(columnText(0)).toEqual(["9 Dec 2026", "10 Dec 2026", "1 Jan 2027"]);
	});

	it("aligns headers to the top and metric headers to the right", () => {
		render(<Table data={NAMED_ROWS} />);
		expect(header("Event")).toHaveClass("align-top", "text-left");
		expect(header("Events")).toHaveClass("align-top", "text-right");
		expect(header("Events").firstElementChild).toHaveClass("justify-end");
	});

	it("starts from the first row after a new sort, page or answer, not after other renders", () => {
		const { rerender } = render(<Table data={NAMED_ROWS} rowsKey="a" />);
		const scroller = screen.getByRole("region", { name: "Statistics table" });
		const scrolled = 40;
		scroller.scrollTop = scrolled;
		scroller.scrollLeft = scrolled;
		rerender(<Table data={[...NAMED_ROWS]} rowsKey="a" />);
		expect(scroller.scrollTop).toBe(scrolled);

		rerender(<Table data={NAMED_ROWS} rowsKey="b" />);
		expect(scroller.scrollTop).toBe(0);
		// The columns the reader scrolled to stay
		expect(scroller.scrollLeft).toBe(scrolled);

		scroller.scrollTop = scrolled;
		fireEvent.click(within(header("Event")).getByRole("button"));
		expect(scroller.scrollTop).toBe(0);

		scroller.scrollTop = scrolled;
		fireEvent.change(screen.getByRole("combobox"), {
			target: { value: "50" },
		});
		expect(scroller.scrollTop).toBe(0);
	});

	it("scrolls sideways in a named frame a keyboard can reach, with an edge shadow", () => {
		render(<Table data={NAMED_ROWS} />);
		const scroller = screen.getByRole("region", { name: "Statistics table" });
		expect(scroller).toHaveAttribute("tabindex", "0");
		expect(scroller).toHaveClass("scroll-fade-x", "overflow-auto");
		expect(scroller).toContainElement(screen.getByRole("table"));
	});
});

describe("StatsTable: Hour, Creative ID and CPM", () => {
	const SLICES: StatRow[] = [
		{ hour: "2026-12-21T12:00Z", creativeId: "li-9", cpm: 10, count: 1 },
		{ hour: "2026-12-21T09:00Z", creativeId: "", cpm: 2.6, count: 2 },
		{ hour: "someday", creativeId: "広告 🚀", cpm: 0, count: 3 },
	];
	const KEYS: readonly GroupKey[] = ["hour", "creativeId", "cpm"];

	it("shows hours in UTC, an empty creative as a dash, prices with two decimals", () => {
		render(<Table data={SLICES} groupKeys={KEYS} />);
		expect(header("Hour")).toHaveTextContent("Hour (UTC)");
		expect(columnText(0)).toEqual([
			"21 Dec 2026, 12:00",
			"21 Dec 2026, 09:00",
			"someday",
		]);
		expect(columnText(1)).toEqual(["li-9", "—", "広告 🚀"]);
		expect(columnText(2)).toEqual(["10.00", "2.60", "0.00"]);
	});

	it("sorts CPM as numbers: 10 after 2.6", () => {
		render(<Table data={SLICES} groupKeys={KEYS} />);
		const sort = within(header("CPM, USD")).getByRole("button");
		fireEvent.click(sort);
		expect(columnText(2)).toEqual(["10.00", "2.60", "0.00"]);
		fireEvent.click(sort);
		expect(columnText(2)).toEqual(["0.00", "2.60", "10.00"]);
	});

	it("sorts hours by time", () => {
		render(<Table data={SLICES} groupKeys={KEYS} />);
		fireEvent.click(within(header("Hour")).getByRole("button"));
		expect(columnText(0)).toEqual([
			// Not a date, so before them
			"someday",
			"21 Dec 2026, 09:00",
			"21 Dec 2026, 12:00",
		]);
	});

	it("a row without a group value does not break the table", () => {
		render(
			<Table
				data={[{ count: 1 }, { hour: null, creativeId: null, cpm: null }]}
				groupKeys={KEYS}
			/>,
		);
		expect(columnText(0)).toEqual(["—", "—"]);
		expect(columnText(1)).toEqual(["—", "—"]);
		expect(columnText(2)).toEqual(["—", "—"]);
	});
});
