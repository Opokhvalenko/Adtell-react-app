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
	/** The auction the event came from; an event without one is placed by its order alone. */
	auctionId?: string;
}

/** What one bid or win event says about a row. */
export type BidUpdate = Pick<
	BidInfo,
	"adapter" | "cpm" | "currency" | "adUnitCode" | "auctionId"
>;

export type AuctionSummary = {
	bids: number;
	/** Every win, AdTell (direct-sold) ones included. */
	wins: number;
	/**
	 * Average CPM of all wins, our own server's included: it wins every slot it fills, so
	 * leaving it out would leave the tile empty on most auctions. Its CPM may be 0, and then
	 * so is the average. `null` before the first win or across currencies.
	 */
	avgWinCpm: number | null;
	/** The currency of the wins (upper case); `null` when there is no average. */
	winCurrency: string | null;
	/** The wins are in different currencies, so they have no average. */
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

/** A row of the slot's current round from the same auction as `update`, if there is one. */
function sameAuctionRow(
	rows: BidInfo[],
	update: BidUpdate,
): BidInfo | undefined {
	if (!update.auctionId) return undefined;
	const current = latestRound(rows, update.adUnitCode);
	return rows.find(
		(b) =>
			b.adUnitCode === update.adUnitCode &&
			b.round === current &&
			b.auctionId === update.auctionId,
	);
}

/**
 * A bid response. In one auction a bidder can answer after an ad has already won the slot (our
 * own ad is drawn without waiting for the bidders), so a bid of the same auction joins the round
 * and the win stays. Any other bid in a slot with a winner opens the next round. The row moves
 * to the end: the table shows the newest first.
 */
export function recordBid(rows: BidInfo[], bid: BidUpdate): BidInfo[] {
	const sameAuction = sameAuctionRow(rows, bid);
	if (sameAuction) {
		// The winner bids again: its row already says what was shown and at what price
		if (rows.some((b) => sameRow(b, bid) && b.winner)) return rows;
		return [
			...rows.filter((b) => !sameRow(b, bid)),
			{ ...bid, round: sameAuction.round, winner: false },
		];
	}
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

/** The auction a slot is in: a new one has no id until Prebid starts it. */
type SlotAuction = { id: string | null; previousId: string | null };

/** The rows of the table, and the last auction of each slot that had one. */
export type AuctionTable = {
	rows: BidInfo[];
	slots: ReadonlyMap<string, SlotAuction>;
};

export const EMPTY_TABLE: AuctionTable = { rows: [], slots: new Map() };

/** An auction for these slots starts: their rows go. Other slots keep their last result. */
export function startAuction(
	{ rows, slots }: AuctionTable,
	codes: readonly string[],
): AuctionTable {
	const next = new Map(slots);
	for (const code of codes) {
		next.set(code, { id: null, previousId: slots.get(code)?.id ?? null });
	}
	return {
		rows: rows.filter((b) => !codes.includes(b.adUnitCode)),
		slots: next,
	};
}

/** Prebid has started the auction: its id is known, and rows of any other leave these slots. */
export function nameAuction(
	{ rows, slots }: AuctionTable,
	codes: readonly string[],
	auctionId: string,
): AuctionTable {
	const next = new Map(slots);
	for (const code of codes) {
		next.set(code, { id: auctionId, previousId: null });
	}
	return {
		rows: rows.filter(
			(b) => !codes.includes(b.adUnitCode) || b.auctionId === auctionId,
		),
		slots: next,
	};
}

/** A bid or a win of an auction that is over for its slot: a newer one has started there. */
export function isLate({ slots }: AuctionTable, update: BidUpdate): boolean {
	const slot = slots.get(update.adUnitCode);
	if (!slot || !update.auctionId) return false;
	return slot.id === null
		? slot.previousId === update.auctionId
		: slot.id !== update.auctionId;
}

/** Every row that names its auction names another one than `update` does. */
function isFromOtherAuction(rows: BidInfo[], update: BidUpdate): boolean {
	const named = rows.filter((b) => b.auctionId);
	return (
		Boolean(update.auctionId) &&
		named.length > 0 &&
		named.every((b) => b.auctionId !== update.auctionId)
	);
}

/**
 * The slot's current round, or the next one when the current one is over: it has a winner,
 * or, for a bid, this bidder already bid in it (a bidder bids once per round, so the last
 * round ended with no win), or, for a win, its rows are all from other auctions. A win after
 * its own bid stays in the bid's round.
 */
function roundOf(
	rows: BidInfo[],
	update: BidUpdate,
	event: "bid" | "win",
): number {
	const current = latestRound(rows, update.adUnitCode);
	const inSlot = rows.filter((b) => b.adUnitCode === update.adUnitCode);
	const inRound = inSlot.filter((b) => b.round === current);
	const roundEnded =
		inSlot.some((b) => b.winner) ||
		(event === "bid"
			? inRound.some((b) => sameRow(b, update))
			: isFromOtherAuction(inRound, update));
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
	const currencies = new Set(won.map((b) => b.currency.toUpperCase()));
	const mixedCurrencies = currencies.size > 1;
	const [winCurrency = null] = mixedCurrencies ? [] : currencies;
	const avgWinCpm =
		won.length && !mixedCurrencies
			? won.reduce((sum, b) => sum + b.cpm, 0) / won.length
			: null;
	return {
		bids: bids.length,
		wins: won.length,
		avgWinCpm,
		winCurrency,
		mixedCurrencies,
	};
}

/** Our own ad or a partner's is on its way to a slot: its win comes once the ad has been drawn. */
const AD_CHOSEN = new Set<string>([
	"hb:directSold:shown",
	"hb:bidsBackHandler",
	"hb:bidsBackHandler:late",
]);

/**
 * The last auction is over and brought no ad at all. Not by Prebid's `auctionEnd`: our own ad server
 * is not part of Prebid's auction and may answer later. The ad module says `none` after both.
 * @param events the newest first
 */
export function endedWithNothing(events: readonly { type: string }[]): boolean {
	// The module logs its units right before it asks the bidders
	const start = events.findIndex(({ type }) => type === "hb:addAdUnits");
	const round = events.slice(0, Math.max(start, 0));
	return (
		round.some(({ type }) => type === "hb:bidsBackHandler:none") &&
		!round.some(({ type }) => AD_CHOSEN.has(type))
	);
}
