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

type DayTotals = {
	count: number;
	wins: number;
	/** The prices of all wins together. */
	paid: number;
};

/** One total per day; the price is weighted by wins, so it is the average over them all. */
function totalsByDay(rows: readonly StatRow[]): Map<string, DayTotals> {
	const byDay = new Map<string, DayTotals>();
	for (const { day, count = 0, wins = 0, cpmAvg } of rows) {
		if (!day) continue;
		const total = byDay.get(day) ?? { count: 0, wins: 0, paid: 0 };
		byDay.set(day, {
			count: total.count + count,
			wins: total.wins + wins,
			paid: total.paid + wins * (cpmAvg ?? 0),
		});
	}
	return byDay;
}

/**
 * The chart's days for rows grouped by day, or by day and event. From the first day with all its
 * events up to today, every day of the range has a place, also one without events. Any other day
 * has one only when the answer has rows for it: a deleted day must not look like a day without
 * events.
 */
export function chartDays(
	rows: readonly StatRow[],
	from: string,
	to: string,
	today: string,
): ChartDay[] {
	const firstFull = firstFullDataDay(today);
	const byDay = totalsByDay(rows);

	const days = new Set(byDay.keys());
	const last = to < today ? to : today;
	const first = from > firstFull ? from : firstFull;
	for (let day = first; day <= last; day = addDays(day, 1)) days.add(day);

	return [...days].sort().map((day) => {
		const { count, wins, paid } = byDay.get(day) ?? {
			count: 0,
			wins: 0,
			paid: 0,
		};
		return {
			day,
			count,
			wins,
			cpmAvg: wins > 0 ? paid / wins : null,
			part: incompletePart(day, firstFull, today),
		};
	});
}
