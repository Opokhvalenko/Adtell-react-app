import { formatFullCount } from "@/lib/format";
import { METRIC_KEYS, type MetricKey } from "../types";

/** "1–25 of 140": the rows shown on this page, or "0 of 0" for an empty table. */
export function pageRangeLabel(
	pageIndex: number,
	pageSize: number,
	total: number,
): string {
	if (total === 0) return "0 of 0";
	const start = Math.min(total, pageIndex * pageSize + 1);
	const end = Math.min(total, (pageIndex + 1) * pageSize);
	return `${formatFullCount(start)}–${formatFullCount(end)} of ${formatFullCount(total)}`;
}

/** Switches one metric and keeps the table columns in the same order as the tiles. */
export function toggleMetricKey(
	selected: MetricKey[],
	key: MetricKey,
): MetricKey[] {
	return METRIC_KEYS.filter((k) =>
		k === key ? !selected.includes(k) : selected.includes(k),
	);
}
