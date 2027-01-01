import type { StatRow, StatsFilters, StatsTotals } from "../types";

/**
 * A bid and its win are two events, and only a win of an AdTell ad counts as its own bid. So the
 * events of one name cannot tell the number of bids: «Bid won» of Prebid has wins and no bids, and
 * with both kinds of wins in one row its bids are only those of AdTell ads.
 * Said once, for the answer, so the card, the table and the file always agree.
 */
export function withKnownBids<
	T extends { rows: StatRow[]; totals: StatsTotals },
>(answer: T, filters: StatsFilters): T {
	const oneEvent = filters.event !== undefined;
	return {
		...answer,
		rows: answer.rows.map((row) =>
			oneEvent || hasFewerBidsThanWins(row) ? { ...row, bids: null } : row,
		),
		totals: oneEvent ? { ...answer.totals, bids: null } : answer.totals,
	};
}

/** Only a row of one event has the `event` key; any other row shows the server's number. */
function hasFewerBidsThanWins({ event, bids, wins = 0 }: StatRow): boolean {
	return event !== undefined && typeof bids === "number" && bids < wins;
}
