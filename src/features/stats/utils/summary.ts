import { formatFullCount } from "@/lib/format";
import { METRIC_KEYS, type MetricKey, type StatRow } from "../types";

/** One chart day added up from its rows; `null` means the metric was not requested. */
export type StatsSummary = {
	count: number | null;
	wins: number | null;
	/** Average CPM weighted by wins, so a day with one win does not count like a day with a hundred. */
	cpmAvg: number | null;
};

export function summarizeStats(rows: StatRow[]): StatsSummary {
	let count: number | null = null;
	let wins: number | null = null;
	let cpmWeighted = 0;
	let cpmWins = 0;

	for (const row of rows) {
		if (row.count !== undefined) count = (count ?? 0) + row.count;
		if (row.wins !== undefined) wins = (wins ?? 0) + row.wins;
		if (row.cpmAvg != null && row.wins) {
			cpmWeighted += row.cpmAvg * row.wins;
			cpmWins += row.wins;
		}
	}

	return { count, wins, cpmAvg: cpmWins > 0 ? cpmWeighted / cpmWins : null };
}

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

/** Rows as the table shows them: metrics that are switched off are left out (for CSV export). */
export function visibleRows(rows: StatRow[], selected: MetricKey[]): StatRow[] {
	const hidden = METRIC_KEYS.filter((key) => !selected.includes(key));
	if (hidden.length === 0) return rows;
	return rows.map((row) => {
		const copy = { ...row };
		for (const key of hidden) delete copy[key];
		return copy;
	});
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
