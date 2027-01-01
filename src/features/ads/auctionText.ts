/** Every visible text of the auction block on Ad Demo. */
export const AUCTION_TEXT = {
	title: "Auction",
	live: "Live",
	waiting: "Waiting for the first auction",
	bids: "Bids",
	wins: "Wins",
	avgCpm: "Avg winning CPM",
	won: "Won",
	/** Next to «Won» for an AdTell ad: sold directly, not through Prebid. */
	direct: "Direct",
	notWon: "Bid",
	// Keep in step with `pickWinner` and `preferredBidderFor` in modules/prebid.auction.js (a test pins the rule)
	howItWorks:
		"An AdTell ad (yours from My ads or the site's own demo ad) always wins its slot, even when another bid pays more. If there is none, the slot's preferred partner wins when it bids: Adtelligent for the banner, Bidmatic for the 300×250 box.",
	lostToOwn: "Lost to an AdTell ad",
	lostTo: (winner: string) => `Lost to ${winner}`,
	mixedCurrencies: "Mixed currencies",
	colBidder: "Bidder",
	colSlot: "Slot",
	colCpm: "CPM",
	colStatus: "Status",
	showing: (shown: number, total: number) =>
		`Showing the latest ${shown} of ${total}`,
	noBids: "No bids yet. They appear here after an auction.",
	noBidsThisTime: "No bids this time. Run the auction again.",
	/** For a screen reader, when an auction ends with no bids. */
	noBidsSpoken: "No bids this time.",
	noWins: "No wins yet",
	testMode: "Test accounts",
	showLog: "Show event log",
	hideLog: "Hide event log",
	latestEvents: (shown: number, total: number) =>
		`Latest ${shown} of ${total} events`,
} as const;

/** The shape shared by the small labels (test accounts, Won, Direct); each adds its own colours. */
export const PILL = "rounded-full px-2 py-0.5 text-xs font-medium";
