import type { GroupKey, StatRow } from "../types";
import { summarizeStats } from "./summary";

/**
 * Points for the chart over time: one per day. Grouped by Day only, the rows already are one per
 * day and are returned as they are. With Event or Adapter too, a day has several rows; they are
 * added up with the same maths as the tiles (sums, CPM weighted by wins), sorted by day.
 * Without Day there is no axis to add up along, so the rows are returned as they are.
 */
export function dailyPoints(
	rows: StatRow[],
	groupKeys: readonly GroupKey[],
): StatRow[] {
	if (!groupKeys.includes("day") || groupKeys.length === 1) return rows;

	const byDay = new Map<string, StatRow[]>();
	for (const row of rows) {
		if (!row.day) continue;
		const group = byDay.get(row.day);
		if (group) group.push(row);
		else byDay.set(row.day, [row]);
	}

	return [...byDay.keys()].sort().map((day) => {
		const total = summarizeStats(byDay.get(day) ?? []);
		const point: StatRow = { day };
		// A missing key, not null: the chart leaves a gap instead of a zero
		if (total.count !== null) point.count = total.count;
		if (total.wins !== null) point.wins = total.wins;
		if (total.cpmAvg !== null) point.cpmAvg = total.cpmAvg;
		return point;
	});
}
