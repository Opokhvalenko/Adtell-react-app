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
import type { MetricKey, StatRow } from "../types";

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
}: {
	open: boolean;
	onClose: () => void;
	data: StatRow[];
	metrics: MetricKey[];
	metricMeta: Record<MetricKey, { label: string }>;
}) {
	return (
		<Modal open={open} onClose={onClose} title={CHART_DIALOG_TITLE} size="5xl">
			<div className="h-[420px]">
				<ResponsiveContainer width="100%" height="100%">
					<LineChart data={data}>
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
