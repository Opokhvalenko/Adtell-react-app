import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { METRICS } from "../constants/metrics";
import type { GroupKey, StatRow } from "../types";
import { CHART_DIALOG_TITLE, CHART_TEXT, ChartModal } from "./ChartModal";

/** Recharts draws nothing in jsdom; the mock shows which points the chart was given. */
vi.mock("recharts", () => {
	const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
	const None = () => null;
	return {
		ResponsiveContainer: Pass,
		LineChart: ({
			data,
			children,
		}: {
			data: StatRow[];
			children?: ReactNode;
		}) => (
			<div>
				<pre data-testid="points">{JSON.stringify(data)}</pre>
				{children}
			</div>
		),
		CartesianGrid: None,
		XAxis: None,
		YAxis: None,
		Tooltip: None,
		Legend: None,
		Line: None,
	};
});

const DAY_EVENT_ROWS: StatRow[] = [
	{ day: "2026-12-13", event: "auctionInit", count: 10, wins: 0 },
	{ day: "2026-12-13", event: "bidWon", count: 2, wins: 2, cpmAvg: 1.5 },
	{ day: "2026-12-14", event: "auctionInit", count: 6, wins: 0 },
];

function renderOpen(data: StatRow[], groupKeys?: readonly GroupKey[]) {
	render(
		<ChartModal
			open
			onClose={() => {}}
			data={data}
			metrics={["count"]}
			metricMeta={METRICS}
			groupKeys={groupKeys}
		/>,
	);
}

function shownPoints(): StatRow[] {
	return JSON.parse(screen.getByTestId("points").textContent ?? "[]");
}

describe("ChartModal points", () => {
	it("draws one point per day when the rows are grouped by Day and Event", async () => {
		renderOpen(DAY_EVENT_ROWS, ["day", "event"]);
		await screen.findByRole("dialog", { name: CHART_DIALOG_TITLE });
		expect(shownPoints()).toEqual([
			{ day: "2026-12-13", count: 12, wins: 2, cpmAvg: 1.5 },
			{ day: "2026-12-14", count: 6, wins: 0 },
		]);
	});

	it("says what a point adds up, naming only the grouped keys", async () => {
		renderOpen(DAY_EVENT_ROWS, ["day", "event"]);
		const dialog = await screen.findByRole("dialog", {
			name: CHART_DIALOG_TITLE,
		});
		expect(dialog).toHaveAccessibleDescription(
			"Each point adds up all events of that day.",
		);
	});

	it("gives the dialog no such line when grouped by Day only", async () => {
		const rows: StatRow[] = [{ day: "2026-12-13", count: 1 }];
		renderOpen(rows);
		const dialog = await screen.findByRole("dialog", {
			name: CHART_DIALOG_TITLE,
		});
		expect(dialog).not.toHaveAccessibleDescription();
		expect(shownPoints()).toEqual(rows);
	});

	it("gives the dialog no such line and keeps the rows when there is no Day", async () => {
		const rows: StatRow[] = [
			{ event: "bidWon", adapter: "prebid", count: 4 },
			{ event: "auctionInit", adapter: "prebid", count: 10 },
		];
		renderOpen(rows, ["event", "adapter"]);
		const dialog = await screen.findByRole("dialog", {
			name: CHART_DIALOG_TITLE,
		});
		expect(dialog).not.toHaveAccessibleDescription();
		expect(shownPoints()).toEqual(rows);
	});
});

describe("CHART_TEXT.perDay", () => {
	it("names adapters, events, or both", () => {
		expect(CHART_TEXT.perDay(["day", "adapter"])).toBe(
			"Each point adds up all adapters of that day.",
		);
		expect(CHART_TEXT.perDay(["day", "event", "adapter"])).toBe(
			"Each point adds up all events and adapters of that day.",
		);
	});
});
