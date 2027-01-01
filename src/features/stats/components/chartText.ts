import type { ChartMetric } from "../api";
import { METRICS } from "../constants/metrics";
import type { IncompleteDay } from "../utils/chartDays";

/** After the date: "29 Dec 2026, not over yet". */
const PARTS: Record<IncompleteDay, string> = {
	today: "not over yet",
	partlyDeleted: "Partly deleted",
};

/** The line under the chart. */
const DAY_NOTES: Record<IncompleteDay, (day: string) => string> = {
	today: (day) => `${day} is ${PARTS.today}`,
	partlyDeleted: (day) => `${day}: ${PARTS.partlyDeleted}`,
};

export const CHART_TEXT = {
	title: "Day by day",
	countsChart: "Events and wins by day",
	priceChart: `${METRICS.cpmAvg.label} by day`,
	loading: "Loading the chart…",
	empty: "No events in this range",
	retry: "Try again",
	retrying: "Trying again…",
	/** The drawing code did not load, for example after a new version of the site. */
	notLoaded:
		"The chart did not load. If trying again does not help, reload the page.",
	/** The backend sent as many rows as it can; the oldest days come first. */
	incomplete:
		"Too many events for one chart: the last days may be missing. Choose fewer days.",
	parts: PARTS,
	dayNotes: DAY_NOTES,
} as const;

/** One colour per metric, always the same; theme tokens, so they follow light and dark. */
export const SERIES_COLORS: Record<ChartMetric, string> = {
	count: "var(--app-accent)",
	wins: "var(--app-chart-2)",
	cpmAvg: "var(--app-chart-3)",
};
