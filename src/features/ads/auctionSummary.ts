export interface BidInfo {
	adapter: string;
	cpm: number;
	currency: string;
	adUnitCode: string;
	winner: boolean;
}

export type AuctionSummary = {
	bids: number;
	wins: number;
	/** Average CPM of the winning bids; `null` before the first win. */
	avgWinCpm: number | null;
};

/** CPM is a price per 1000 impressions, so the tiles show an average, not a "revenue" sum. */
export function summarizeBids(bids: BidInfo[]): AuctionSummary {
	const won = bids.filter((b) => b.winner);
	const avgWinCpm = won.length
		? won.reduce((sum, b) => sum + b.cpm, 0) / won.length
		: null;
	return { bids: bids.length, wins: won.length, avgWinCpm };
}
