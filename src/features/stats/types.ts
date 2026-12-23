/** What `GET /api/analytics/stats` can compute (it groups by `day`, `event`, `adapter`). */
export const METRIC_KEYS = ["count", "wins", "cpmAvg"] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

/** What the stats endpoint groups by, in the order the backend applies them (`analytics/schemas.ts`). */
export const GROUP_KEYS = ["day", "event", "adapter"] as const;

export type GroupKey = (typeof GROUP_KEYS)[number];

/** What any stats table cell holds: a group value (day, event, adapter) or a metric. */
export type StatCell = string | number | null;

/** One row of the stats response; only the requested groups and metrics are present. */
export interface StatRow {
	/** UTC calendar day, `YYYY-MM-DD`. A group value is `null` when the event had none. */
	day?: string | null;
	event?: string | null;
	/** `null` for an event no bidder sent (a page view). */
	adapter?: string | null;
	count?: number;
	wins?: number;
	/** Average CPM of winning bids; `null` when there were no wins. */
	cpmAvg?: number | null;
}
