/** What `GET /api/analytics/stats` can compute. */
export const METRIC_KEYS = ["count", "bids", "wins", "cpmAvg"] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

/** What the stats endpoint groups by, in the order the backend applies them (`analytics/schemas.ts`). */
export const GROUP_KEYS = [
	"day",
	"hour",
	"event",
	"adapter",
	"creativeId",
	"cpm",
] as const;

export type GroupKey = (typeof GROUP_KEYS)[number];

/** The grouping a visit starts with. */
export const DEFAULT_GROUP_KEYS: readonly GroupKey[] = [
	"day",
	"event",
	"adapter",
];

/** What any stats table cell holds: a group value or a metric. */
export type StatCell = string | number | null;

/** One row of the stats response; only the requested groups and metrics are present. */
export interface StatRow {
	/** UTC calendar day, `YYYY-MM-DD`. A group value is `null` when the event had none. */
	day?: string | null;
	/** UTC hour, `2026-12-21T12:00Z`. */
	hour?: string | null;
	event?: string | null;
	/** `null` for an event no bidder sent (a page view). */
	adapter?: string | null;
	/** `""` for an event without a creative. */
	creativeId?: string | null;
	/** The event's own price, the one group value that is a number; 0 for an event without one. */
	cpm?: number | null;
	count?: number;
	/** `null`: the events asked for cannot tell it (`utils/bids.ts`). */
	bids?: number | null;
	wins?: number;
	/** Average CPM of winning bids; `null` when there were no wins. */
	cpmAvg?: number | null;
}

/** Filters by value: only events with exactly this value; a missing key filters nothing. */
export interface StatsFilters {
	event?: string;
	adapter?: string;
	creativeId?: string;
	/** Inclusive bounds of the event's own price; an event without one counts as 0. */
	cpmMin?: number;
	cpmMax?: number;
}

/** How many filters are on. One taken away stays as an `undefined` key, and a price of 0 is a filter. */
export const countFilters = (filters: StatsFilters): number =>
	Object.values(filters).filter((value) => value !== undefined).length;

/** The metrics over all rows the filters match, not only the loaded ones. */
export type StatsTotals = Pick<StatRow, MetricKey>;

/** One loaded block of rows, with what it was asked for: columns and page labels follow these. */
export interface StatsBlock {
	from: string;
	to: string;
	rows: StatRow[];
	totalRows: number;
	totals: StatsTotals;
	/** The grouping of the rows, as `groupByParam` writes it. */
	groupBy: string;
	filters: StatsFilters;
	/** Which thousand of the rows, from 1. */
	block: number;
}
