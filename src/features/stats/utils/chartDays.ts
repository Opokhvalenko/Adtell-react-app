import type { StatRow } from "../types";
import { addDays, firstFullDataDay } from "./dates";

/** Why a day's numbers are lower than the day really had. */
export type IncompleteDay = "today" | "partlyDeleted";

/** One place on the chart's day axis. */
export type ChartDay = {
	/** UTC day, `YYYY-MM-DD`. */
	day: string;
	count: number;
	wins: number;
	/** `null` on a day without wins: no bar, not a price of 0. */
	cpmAvg: number | null;
	part: IncompleteDay | null;
};

function incompletePart(
	day: string,
	firstFull: string,
	today: string,
): IncompleteDay | null {
	if (day === today) return "today";
	return day < firstFull ? "partlyDeleted" : null;
}

/**
 * The chart's days for rows grouped by day. From the first day with all its events up to today,
 * every day of the range has a place, also one without events. Any other day has one only when
 * the answer has rows for it: a deleted day must not look like a day without events.
 */
export function chartDays(
	rows: readonly StatRow[],
	from: string,
	to: string,
	today: string,
): ChartDay[] {
	const firstFull = firstFullDataDay(today);
	const byDay = new Map<string, StatRow>();
	for (const row of rows) if (row.day) byDay.set(row.day, row);

	const days = new Set(byDay.keys());
	const last = to < today ? to : today;
	const first = from > firstFull ? from : firstFull;
	for (let day = first; day <= last; day = addDays(day, 1)) days.add(day);

	return [...days].sort().map((day) => {
		const row = byDay.get(day);
		return {
			day,
			count: row?.count ?? 0,
			wins: row?.wins ?? 0,
			cpmAvg: row?.cpmAvg ?? null,
			part: incompletePart(day, firstFull, today),
		};
	});
}
