import { useMemo } from "react";
import {
	CartesianGrid,
	Legend,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import Modal from "@/components/ui/Modal";
import { formatAbsoluteDate, formatDayMonth } from "@/lib/format";
import type { GroupKey, MetricKey, StatRow } from "../types";
import { dailyPoints } from "../utils/chartPoints";

/** The axis shows "13 Dec"; a value that is not a real day (or no day at all) stays as it is. */
export function dayTick(value: unknown): string {
	const text = typeof value === "string" ? value : "";
	return formatDayMonth(text) ?? text;
}

/** The tooltip names the full day, "13 Dec 2026". */
export function dayTitle(value: unknown): string {
	const text = typeof value === "string" ? value : "";
	return formatAbsoluteDate(text) ?? text;
}

/** Theme tokens, so the chart follows light and dark like the rest of the page */
const SERIES_COLORS = [
	"var(--app-accent)",
	"var(--app-chart-2)",
	"var(--app-chart-3)",
] as const;
const DAY_ONLY: readonly GroupKey[] = ["day"];

/** Says what a point adds up when the rows were grouped by more than Day; names only those keys. */
export const CHART_TEXT = {
	perDay: (groupKeys: readonly GroupKey[]): string => {
		const event = groupKeys.includes("event");
		const adapter = groupKeys.includes("adapter");
		const what =
			event && adapter ? "events and adapters" : event ? "events" : "adapters";
		return `Each point adds up all ${what} of that day.`;
	},
} as const;

/** The dialog's accessible name and visible title. */
export const CHART_DIALOG_TITLE = "Metrics Comparison";
const AXIS_TICK = { fill: "var(--app-muted)", fontSize: 12 };
const TOOLTIP_STYLE = {
	background: "var(--app-surface)",
	border: "1px solid var(--app-border)",
	color: "var(--app-fg)",
	borderRadius: "var(--radius-control, 6px)",
};

/** The Stats chart in the shared dialog: focus trap, Escape, initial focus and focus return. */
export function ChartModal({
	open,
	onClose,
	data,
	metrics,
	metricMeta,
	groupKeys = DAY_ONLY,
}: {
	open: boolean;
	onClose: () => void;
	data: StatRow[];
	metrics: MetricKey[];
	metricMeta: Record<MetricKey, { label: string }>;
	/** What the rows are grouped by; with more than Day a point adds up that day's rows. */
	groupKeys?: readonly GroupKey[];
}) {
	// Not limited to `open`: the chart would go blank during the closing animation
	const points = useMemo(() => dailyPoints(data, groupKeys), [data, groupKeys]);
	const combined = groupKeys.includes("day") && groupKeys.length > 1;
	return (
		<Modal
			open={open}
			onClose={onClose}
			title={CHART_DIALOG_TITLE}
			description={combined ? CHART_TEXT.perDay(groupKeys) : undefined}
			size="5xl"
		>
			<div className="h-[420px]">
				<ResponsiveContainer width="100%" height="100%">
					<LineChart data={points}>
						<CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" />
						<XAxis
							dataKey={(d: StatRow) => d.day ?? ""}
							stroke="var(--app-border)"
							tick={AXIS_TICK}
							tickFormatter={dayTick}
						/>
						<YAxis stroke="var(--app-border)" tick={AXIS_TICK} />
						<Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={dayTitle} />
						<Legend />
						{metrics.map((m, index) => (
							<Line
								key={m}
								type="monotone"
								dataKey={m}
								name={metricMeta[m].label}
								stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
								dot
							/>
						))}
					</LineChart>
				</ResponsiveContainer>
			</div>
		</Modal>
	);
}
