import type { MetricKey } from "../types";
import type { IncompleteDay } from "../utils/chartDays";

const PARTS: Record<IncompleteDay, string> = {
	today: "Today, so far",
	partlyDeleted: "Partly deleted",
};

export const CHART_TEXT = {
	title: "Day by day",
	countsChart: "Events and wins by day",
	priceChart: "Average eCPM by day",
	loading: "Loading the chart…",
	empty: "No events in this range",
	retry: "Try again",
	retrying: "Trying again…",
	/** The drawing code did not load, for example after a new version of the site. */
	notLoaded:
		"The chart did not load. If trying again does not help, reload the page.",
	parts: PARTS,
} as const;

/** One colour per metric, always the same; theme tokens, so they follow light and dark. */
export const SERIES_COLORS: Record<MetricKey, string> = {
	count: "var(--app-accent)",
	wins: "var(--app-chart-2)",
	cpmAvg: "var(--app-chart-3)",
};
