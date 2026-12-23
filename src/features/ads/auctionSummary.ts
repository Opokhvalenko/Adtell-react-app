import { OWN_AD_SERVER_BIDDER } from "./auctionNames";

export interface BidInfo {
	adapter: string;
	cpm: number;
	currency: string;
	adUnitCode: string;
	winner: boolean;
	/**
	 * The slot's auction round this row last took part in. A row from an older round is
	 * never explained by a newer round's winner.
	 */
	round: number;
}

/** What one bid or win event says about a row. */
export type BidUpdate = Pick<
	BidInfo,
	"adapter" | "cpm" | "currency" | "adUnitCode"
>;

export type AuctionSummary = {
	bids: number;
	/** Every win, AdTell (direct-sold) ones included. */
	wins: number;
	/** Wins of our own ad server: sold directly, so their CPM (often 0) is not a market price. */
	directWins: number;
	/**
	 * Average CPM of the programmatic wins; `null` before the first one, when only AdTell ads
	 * won, or across currencies.
	 */
	avgWinCpm: number | null;
	/** The currency of the programmatic wins (upper case); `null` when there is no average. */
	winCurrency: string | null;
	/** The programmatic wins are in different currencies, so they have no average. */
	mixedCurrencies: boolean;
};

/** Why a bid did not win: only when another bid won the same slot in the same round. */
export type LossReason = { kind: "own" } | { kind: "other"; winner: string };

const sameRow = (a: BidUpdate, b: BidUpdate) =>
	a.adUnitCode === b.adUnitCode && a.adapter === b.adapter;

function latestRound(rows: BidInfo[], slot: string): number {
	return rows.reduce(
		(max, b) => (b.adUnitCode === slot ? Math.max(max, b.round) : max),
		0,
	);
}

/** One winner per slot: a new bid or a new win in a slot ends the previous win there. */
function withoutSlotWinner(rows: BidInfo[], update: BidUpdate): BidInfo[] {
	return rows
		.filter((b) => !sameRow(b, update))
		.map((b) =>
			b.adUnitCode === update.adUnitCode && b.winner
				? { ...b, winner: false }
				: b,
		);
}

/**
 * A bid response. If the slot already has a winner, the previous round is over and this
 * bid opens the next one. The row moves to the end: the table shows the newest first.
 */
export function recordBid(rows: BidInfo[], bid: BidUpdate): BidInfo[] {
	return [
		...withoutSlotWinner(rows, bid),
		{ ...bid, round: roundOf(rows, bid, "bid"), winner: false },
	];
}

/**
 * A win. A slot reports one win per round, so a slot that already has a winner is in the
 * next round (an AdTell ad has no bid response, only this event).
 */
export function recordWin(rows: BidInfo[], win: BidUpdate): BidInfo[] {
	const round = roundOf(rows, win, "win");
	const sameRoundBid = rows.find(
		(b) => sameRow(b, win) && !b.winner && b.round === round,
	);
	return [
		...withoutSlotWinner(rows, win),
		{
			...win,
			// Only this round's own bid fills a missing CPM: an AdTell ad may win at 0
			cpm: win.cpm || (sameRoundBid?.cpm ?? 0),
			round,
			winner: true,
		},
	];
}

/**
 * The slot's current round, or the next one when the current one is over: it has a winner,
 * or, for a bid, this bidder already bid in it (a bidder bids once per round, so the last
 * round ended with no win). A win after its own bid stays in the bid's round.
 */
function roundOf(
	rows: BidInfo[],
	update: BidUpdate,
	event: "bid" | "win",
): number {
	const current = latestRound(rows, update.adUnitCode);
	const roundEnded = rows.some(
		(b) =>
			b.adUnitCode === update.adUnitCode &&
			(b.winner ||
				(event === "bid" && sameRow(b, update) && b.round === current)),
	);
	return roundEnded ? current + 1 : current;
}

/** Reads all rows, not only the ones on screen: the winner may be in a hidden row. */
export function lossReason(bid: BidInfo, bids: BidInfo[]): LossReason | null {
	if (bid.winner) return null;
	const winner = bids.find(
		(b) => b.winner && b.adUnitCode === bid.adUnitCode && b.round === bid.round,
	);
	if (!winner) return null;
	return winner.adapter === OWN_AD_SERVER_BIDDER
		? { kind: "own" }
		: { kind: "other", winner: winner.adapter };
}

/** CPM is a price per 1000 impressions, so the tiles show an average, not a "revenue" sum. */
export function summarizeBids(bids: BidInfo[]): AuctionSummary {
	const won = bids.filter((b) => b.winner);
	const programmatic = won.filter((b) => b.adapter !== OWN_AD_SERVER_BIDDER);
	const currencies = new Set(programmatic.map((b) => b.currency.toUpperCase()));
	const mixedCurrencies = currencies.size > 1;
	const [winCurrency = null] = mixedCurrencies ? [] : currencies;
	const avgWinCpm =
		programmatic.length && !mixedCurrencies
			? programmatic.reduce((sum, b) => sum + b.cpm, 0) / programmatic.length
			: null;
	return {
		bids: bids.length,
		wins: won.length,
		directWins: won.length - programmatic.length,
		avgWinCpm,
		winCurrency,
		mixedCurrencies,
	};
}
