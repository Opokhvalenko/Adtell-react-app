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
} as const;
