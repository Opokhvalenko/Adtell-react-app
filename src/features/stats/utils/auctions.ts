import type { StatsDays } from "../api";
import { TILE_TEXT } from "../components/tileText";
import { countFilters, type StatsBlock } from "../types";

/** The event the Advertise page counts auctions by, too (`auctions` of the summary). */
const AUCTION_EVENT = "auctionInit";

export type AuctionTotal = {
	/** `null`: not known. */
	value: number | null;
	/** Why it is not known. */
	hint: string | null;
};

const NOT_KNOWN: AuctionTotal = { value: null, hint: null };

/**
 * Auctions of the dates the other totals (`block`) are of. They come from the chart's answer, so
 * they cost no request; an auction has no bidder or price, so filters cannot apply to it.
 */
export function auctionTotal(
	days: StatsDays | undefined,
	block: StatsBlock | undefined,
): AuctionTotal {
	if (!block) return NOT_KNOWN;
	if (countFilters(block.filters) > 0)
		return { value: null, hint: TILE_TEXT.noFiltersOnly };
	const sameEvents =
		days?.from === block.from &&
		days.to === block.to &&
		countFilters(days.filters) === 0;
	if (!sameEvents) return NOT_KNOWN;
	if (!days.isComplete) return { value: null, hint: TILE_TEXT.fewerDays };
	const value = days.rows
		.filter((row) => row.event === AUCTION_EVENT)
		.reduce((sum, row) => sum + (row.count ?? 0), 0);
	return { value, hint: null };
}
