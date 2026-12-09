import { useId } from "react";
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
import { Button } from "@/components/ui/Button";
import type { MetricKey, StatRow } from "../types";

/** Theme tokens, so the chart follows light and dark like the rest of the page */
const SERIES_COLORS = [
	"var(--app-accent)",
	"var(--app-chart-2)",
	"var(--app-chart-3)",
] as const;
const AXIS_TICK = { fill: "var(--app-muted)", fontSize: 12 };
const TOOLTIP_STYLE = {
	background: "var(--app-surface)",
	border: "1px solid var(--app-border)",
	color: "var(--app-fg)",
	borderRadius: "var(--radius-control, 6px)",
};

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
	const titleId = useId();
	if (!open) return null;

	return (
		// Above the sticky header (z-50)
		<div className="fixed inset-0 z-60 flex items-center justify-center p-4">
			<button
				type="button"
				aria-label="Close chart modal"
				className="absolute inset-0 bg-black/50"
				onClick={onClose}
				onKeyDown={(e) => {
					if (e.key === "Escape" || e.key === "Enter" || e.key === " ")
						onClose();
				}}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				className="relative w-full max-w-5xl rounded-dialog border border-border bg-surface p-4 text-fg shadow-xl"
				onClick={(e) => e.stopPropagation()}
				onKeyDown={(e) => e.stopPropagation()}
			>
				<div className="flex items-center justify-between mb-3">
					<h2 id={titleId} className="text-xl font-semibold">
						Metrics Comparison
					</h2>
					<Button size="sm" onClick={onClose}>
						Close
					</Button>
				</div>
				<div className="h-[420px]">
					<ResponsiveContainer width="100%" height="100%">
						<LineChart data={data}>
							<CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" />
							<XAxis
								dataKey={(d: StatRow) => d.day ?? ""}
								stroke="var(--app-border)"
								tick={AXIS_TICK}
							/>
							<YAxis stroke="var(--app-border)" tick={AXIS_TICK} />
							<Tooltip contentStyle={TOOLTIP_STYLE} />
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
			</div>
		</div>
	);
}
