import { formatFullCount } from "@/lib/format";
import { BLOCK_ROWS } from "../utils/statsBlock";

/** The texts of the Stats rows, the same for the table and for the cards of a phone. */
export const TABLE_TEXT = {
	loading: "Loading…",
	empty: "No data",
	retry: "Try again",
	retrying: "Trying again…",
	tooManyToSort: `Sorting works up to ${formatFullCount(BLOCK_ROWS)} rows. Choose fewer days or groups.`,
	frame: "Statistics table",
	/** The list of rows on a phone. */
	rows: "Rows",
} as const;

/** Read out by a screen reader, not shown. */
export const STATUS_TEXT = {
	updated: (rows: number) => `Statistics updated: ${rowsText(rows)}.`,
	page: (range: string) => `Rows ${range}.`,
} as const;

function rowsText(rows: number): string {
	if (rows === 0) return "no rows";
	return rows === 1 ? "1 row" : `${formatFullCount(rows)} rows`;
}
