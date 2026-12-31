import type { StatRow } from "../types";

/** CPM is the price of a thousand impressions. */
const CPM_IMPRESSIONS = 1000;

/** What the wins of a row, or of the totals, cost. Not rounded; `null` when it is not known. */
export function revenueOf({
	wins,
	cpmAvg,
}: Pick<StatRow, "wins" | "cpmAvg">): number | null {
	// No wins have no average price, but their revenue is known
	if (wins === 0) return 0;
	if (wins === undefined || cpmAvg == null) return null;
	return (wins * cpmAvg) / CPM_IMPRESSIONS;
}
