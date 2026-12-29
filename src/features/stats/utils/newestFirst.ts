import type { StatRow } from "../types";

/** The hour says the day too; a row without a date goes last. */
function dateOf(row: StatRow): string {
	return row.hour || row.day || "";
}

/**
 * Rows from the newest hour or day; the API sends the oldest first. Rows of one date keep their
 * order, and so do rows not grouped by a date.
 */
export function newestFirst(rows: readonly StatRow[]): StatRow[] {
	return [...rows].sort((a, b) => {
		const left = dateOf(a);
		const right = dateOf(b);
		if (left === right) return 0;
		return left < right ? 1 : -1;
	});
}
