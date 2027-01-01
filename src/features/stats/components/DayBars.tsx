import {
	Bar,
	BarChart,
	type BarShapeProps,
	CartesianGrid,
	Rectangle,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { formatAbsoluteDate, formatCount, formatDayMonth } from "@/lib/format";
import type { ChartMetric } from "../api";
import { METRICS } from "../constants/metrics";
import type { ChartDay } from "../utils/chartDays";
import { CHART_TEXT, SERIES_COLORS } from "./chartText";

const AXIS_TICK = { fill: "var(--app-muted)", fontSize: 12 };
const AXIS_WIDTH = 56;
/** Aimed for; the axis takes the nearest round step. */
const VALUE_TICKS = 5;
const BAR_MAX_PX = 24;
const BAR_GAP_PX = 2;
/** Rounded where the value ends, square on the axis. */
const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
const TOOLTIP_STYLE = {
	background: "var(--app-surface)",
	border: "1px solid var(--app-border)",
	color: "var(--app-fg)",
	borderRadius: "var(--radius-control, 6px)",
	fontSize: 13,
};
const TOOLTIP_TEXT = { color: "var(--app-fg)" };
const INCOMPLETE_OPACITY = 0.35;
/** The charts share the day under the pointer. */
const SYNC_ID = "stats-days";
const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };

/** "28 Dec" on the axis. */
const dayTick = (day: string): string => formatDayMonth(day) ?? day;

/** "29 Dec 2026, not over yet" above the numbers of one day. */
function dayTitle(day: ChartDay): string {
	const date = formatAbsoluteDate(day.day) ?? day.day;
	return day.part ? `${date}, ${CHART_TEXT.parts[day.part]}` : date;
}

/** An incomplete day is lighter; its outline keeps the bar visible against the page. */
function DayBar(props: BarShapeProps) {
	const { part }: ChartDay = props.payload;
	return (
		<Rectangle
			{...props}
			fillOpacity={part ? INCOMPLETE_OPACITY : 1}
			stroke={part ? props.fill : "none"}
		/>
	);
}

type OneChartProps = {
	days: ChartDay[];
	metrics: readonly ChartMetric[];
	label: string;
	/** The lower chart names the days for both. */
	showDays: boolean;
	formatTick: (value: number) => string;
	wholeNumbers: boolean;
};

function OneChart(props: OneChartProps) {
	const { days, metrics, label, showDays, formatTick, wholeNumbers } = props;
	// The metrics of one chart share its axis, so they read the same way
	const { fmt } = METRICS[metrics[0]];
	return (
		<ResponsiveContainer width="100%" height="100%">
			<BarChart
				data={days}
				syncId={SYNC_ID}
				margin={MARGIN}
				barGap={BAR_GAP_PX}
				aria-label={label}
			>
				<CartesianGrid vertical={false} stroke="var(--app-border)" />
				<XAxis
					dataKey="day"
					stroke="var(--app-border)"
					tickLine={false}
					tick={showDays && AXIS_TICK}
					height={showDays ? 24 : 12}
					tickFormatter={dayTick}
				/>
				<YAxis
					niceTicks="snap125"
					width={AXIS_WIDTH}
					axisLine={false}
					tickLine={false}
					tick={AXIS_TICK}
					tickCount={VALUE_TICKS}
					interval={0}
					allowDecimals={!wholeNumbers}
					tickFormatter={formatTick}
				/>
				<Tooltip
					formatter={(value) => fmt(Number(value))}
					separator=": "
					contentStyle={TOOLTIP_STYLE}
					itemStyle={TOOLTIP_TEXT}
					cursor={{ fill: "var(--app-surface-2)", stroke: "none" }}
					isAnimationActive={false}
					labelFormatter={(day, items) =>
						items[0] ? dayTitle(items[0].payload) : dayTick(String(day))
					}
				/>
				{metrics.map((key) => (
					<Bar
						key={key}
						dataKey={key}
						name={METRICS[key].label}
						fill={SERIES_COLORS[key]}
						maxBarSize={BAR_MAX_PX}
						radius={BAR_RADIUS}
						shape={DayBar}
						isAnimationActive={false}
					/>
				))}
			</BarChart>
		</ResponsiveContainer>
	);
}

const COUNTS = ["count", "wins"] as const;
const PRICE = ["cpmAvg"] as const;
const priceTick = (value: number): string => METRICS.cpmAvg.fmt(value);

/** Two charts over one day axis: a price beside thousands of events would be a flat line. */
export function DayBars({ days }: { days: ChartDay[] }) {
	return (
		<div className="flex h-full flex-col gap-2">
			<div className="min-h-0 flex-[3]">
				<OneChart
					days={days}
					metrics={COUNTS}
					label={CHART_TEXT.countsChart}
					showDays={false}
					formatTick={formatCount}
					wholeNumbers
				/>
			</div>
			<div className="min-h-0 flex-[2]">
				<OneChart
					days={days}
					metrics={PRICE}
					label={CHART_TEXT.priceChart}
					showDays
					formatTick={priceTick}
					wholeNumbers={false}
				/>
			</div>
		</div>
	);
}
