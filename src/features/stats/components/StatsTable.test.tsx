import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useColumns } from "../hooks/useColumns";
import type { MetricKey, StatRow } from "../types";
import { StatsTable } from "./StatsTable";

const METRICS_SHOWN: MetricKey[] = ["count", "wins"];
/** Column order of `useColumns`: day, event, adapter, then the selected metrics. */
const ADAPTER_COLUMN = 2;

function Table({
	data,
	metrics = METRICS_SHOWN,
}: {
	data: StatRow[];
	metrics?: MetricKey[];
}) {
	const { columns } = useColumns(metrics);
	return <StatsTable data={data} columns={columns} selectedMetrics={metrics} />;
}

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
	return screen.getByRole("columnheader", { name: new RegExp(`^${name}`) });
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

	it("filters a text column and shows only the matching rows", () => {
		render(<Table data={ROWS} />);
		fireEvent.change(screen.getByRole("textbox", { name: "Filter Adapter" }), {
			target: { value: "second" },
		});
		expect(adapterOrder()).toEqual(["c-second-5", "e-second-1"]);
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
			["none", "0", "—"],
			["some", "3", "1.50"],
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
			.slice(ADAPTER_COLUMN + 1)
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
});
