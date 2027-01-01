/** The texts of the number cards; those a filter brings must fit one line of a 320 px phone. */
export const TILE_TEXT = {
	list: "Totals",
	auctions: "Auctions",
	noEvents: "No events in this range",
	/** The chart and the table below say these two in full. */
	noMatch: "No matches",
	deleted: "Already deleted",
	noAuctions: "No auctions yet",
	noBids: "No bids yet",
	noWins: "No wins yet",
	/** An auction has no bidder or price to filter by. */
	noFiltersOnly: "Only without filters",
	/** A bid and its win are two events. */
	noEventFilter: "Not for one event",
	/** Fewer bids than wins: some events were lost on the way. */
	bidsLost: "Some bids missing",
	/** The backend has more rows than it can send at once. */
	fewerDays: "Choose fewer days",
} as const;
