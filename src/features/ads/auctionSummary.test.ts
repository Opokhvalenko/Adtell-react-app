import { describe, expect, it } from "vitest";
import { OWN_AD_SERVER_BIDDER } from "./auctionNames";
import {
	type BidInfo,
	type BidUpdate,
	lossReason,
	recordBid,
	recordWin,
	summarizeBids,
} from "./auctionSummary";

const TOP = "ad-top";
const SIDE = "ad-side";

const bid = (
	adapter: string,
	cpm: number,
	winner: boolean,
	currency = "USD",
): BidInfo => ({
	adapter,
	cpm,
	currency,
	adUnitCode: TOP,
	winner,
	round: 0,
});

const inAuction = (auctionId: string, event: BidUpdate): BidUpdate => ({
	...event,
	auctionId,
});

const update = (adapter: string, cpm: number, adUnitCode = TOP): BidUpdate => ({
	adapter,
	cpm,
	currency: "USD",
	adUnitCode,
});

const row = (rows: BidInfo[], adapter: string, adUnitCode = TOP) =>
	rows.find((b) => b.adapter === adapter && b.adUnitCode === adUnitCode);

describe("summarizeBids", () => {
	it("counts bids and wins and averages the winning CPM", () => {
		expect(
			summarizeBids([bid("a", 1, true), bid("b", 3, true), bid("c", 9, false)]),
		).toEqual({
			bids: 3,
			wins: 2,
			avgWinCpm: 2,
			winCurrency: "USD",
			mixedCurrencies: false,
		});
	});

	it("has no average before the first win", () => {
		expect(summarizeBids([bid("a", 1, false)]).avgWinCpm).toBeNull();
		expect(summarizeBids([])).toEqual({
			bids: 0,
			wins: 0,
			avgWinCpm: null,
			winCurrency: null,
			mixedCurrencies: false,
		});
	});

	it("treats the currency code case-insensitively", () => {
		const summary = summarizeBids([
			bid("a", 1, true, "USD"),
			bid("b", 2, true, "usd"),
		]);
		expect(summary.avgWinCpm).toBe(1.5);
		expect(summary.winCurrency).toBe("USD");
	});

	it("has no average across different currencies", () => {
		const summary = summarizeBids([
			bid("a", 1, true, "USD"),
			bid("b", 2, true, "EUR"),
		]);
		expect(summary).toMatchObject({
			wins: 2,
			avgWinCpm: null,
			winCurrency: null,
			mixedCurrencies: true,
		});
	});
});

describe("summarizeBids with AdTell (direct-sold) wins", () => {
	it("counts a direct win in the average like any other win", () => {
		const summary = summarizeBids([
			bid(OWN_AD_SERVER_BIDDER, 0, true),
			{ ...bid("adtelligent", 2, true), adUnitCode: SIDE },
		]);
		expect(summary).toEqual({
			bids: 2,
			wins: 2,
			avgWinCpm: 1,
			winCurrency: "USD",
			mixedCurrencies: false,
		});
	});

	it("averages our own server's CPM when only AdTell ads won, 0 included", () => {
		expect(summarizeBids([bid(OWN_AD_SERVER_BIDDER, 0, true)])).toEqual({
			bids: 1,
			wins: 1,
			avgWinCpm: 0,
			winCurrency: "USD",
			mixedCurrencies: false,
		});
	});

	it("checks currencies over every win, direct ones included", () => {
		const summary = summarizeBids([
			bid(OWN_AD_SERVER_BIDDER, 1, true, "EUR"),
			{ ...bid("adtelligent", 3, true, "USD"), adUnitCode: SIDE },
		]);
		expect(summary).toMatchObject({
			avgWinCpm: null,
			winCurrency: null,
			mixedCurrencies: true,
		});
	});
});

describe("recordBid and recordWin", () => {
	it("an AdTell ad that renders after the bid explains the loss", () => {
		let rows = recordBid([], update("adtelligent", 5));
		const before = row(rows, "adtelligent");
		expect(before && lossReason(before, rows)).toBeNull();

		rows = recordWin(rows, update(OWN_AD_SERVER_BIDDER, 1));
		const after = row(rows, "adtelligent");
		expect(after && lossReason(after, rows)).toEqual({ kind: "own" });
	});

	it("an AdTell ad with CPM 0 still wins and explains the loss", () => {
		let rows = recordBid([], update("adtelligent", 5));
		rows = recordWin(rows, update(OWN_AD_SERVER_BIDDER, 0));
		const own = row(rows, OWN_AD_SERVER_BIDDER);
		expect(own).toMatchObject({ cpm: 0, winner: true });
		const lost = row(rows, "adtelligent");
		expect(lost && lossReason(lost, rows)).toEqual({ kind: "own" });
	});

	it("keeps one winner per slot across rounds", () => {
		// Round 1: the AdTell ad wins
		let rows = recordBid([], update("adtelligent", 5));
		rows = recordWin(rows, update(OWN_AD_SERVER_BIDDER, 1));
		// Round 2: the ad is paused, Adtelligent wins
		rows = recordBid(rows, update("adtelligent", 5));
		rows = recordWin(rows, update("adtelligent", 5));

		expect(summarizeBids(rows).wins).toBe(1);
		const own = row(rows, OWN_AD_SERVER_BIDDER);
		expect(own?.winner).toBe(false);
		// The old AdTell row is from round 1: round 2's winner does not explain it
		expect(own && lossReason(own, rows)).toBeNull();
	});

	it("a new round without a winner ends the last round's win", () => {
		// Round 1: the AdTell ad wins
		let rows = recordBid([], update("adtelligent", 5));
		rows = recordWin(rows, update(OWN_AD_SERVER_BIDDER, 1));
		// Round 2: a bid, but no win (the ad frame timed out, the slot shows the empty bar)
		rows = recordBid(rows, update("adtelligent", 5));
		expect(summarizeBids(rows).wins).toBe(0);
		const bidRow = row(rows, "adtelligent");
		expect(bidRow && lossReason(bidRow, rows)).toBeNull();
	});

	it("a win in a slot that already has a winner opens the next round", () => {
		// Round 1: Adtelligent wins
		let rows = recordBid([], update("adtelligent", 5));
		rows = recordWin(rows, update("adtelligent", 5));
		// Round 2: Adtelligent sends no bid, the AdTell ad wins alone
		rows = recordWin(rows, update(OWN_AD_SERVER_BIDDER, 1));
		expect(summarizeBids(rows).wins).toBe(1);
		const old = row(rows, "adtelligent");
		// It did not bid in round 2: no "Lost to an AdTell ad"
		expect(old && lossReason(old, rows)).toBeNull();
	});

	it("a CPM 0 win does not take last round's CPM", () => {
		let rows = recordWin([], update(OWN_AD_SERVER_BIDDER, 1));
		rows = recordWin(rows, update(OWN_AD_SERVER_BIDDER, 0));
		expect(row(rows, OWN_AD_SERVER_BIDDER)?.cpm).toBe(0);
	});

	it("a win takes no CPM from the same bidder's bid of an older round", () => {
		let rows = recordBid([], update("a", 4));
		rows = recordWin(rows, update("b", 1));
		rows = recordWin(rows, update("a", 0));
		expect(row(rows, "a")?.cpm).toBe(0);
	});

	it("a bidder bidding again starts the next round when the last one had no win", () => {
		// Round 1: A and B bid, nothing wins (the ad frame timed out)
		let rows = recordBid([], update("a", 1));
		rows = recordBid(rows, update("b", 2));
		// Round 2: only A bids, and A wins
		rows = recordBid(rows, update("a", 1));
		rows = recordWin(rows, update("a", 1));
		const old = row(rows, "b");
		// B did not bid in round 2: no "Lost to a"
		expect(old && lossReason(old, rows)).toBeNull();
	});

	it("a second bid in the same round stays in that round", () => {
		let rows = recordBid([], update("a", 1));
		rows = recordWin(rows, update("a", 1));
		rows = recordBid(rows, update("a", 1));
		rows = recordBid(rows, update("b", 2));
		expect(row(rows, "a")?.round).toBe(row(rows, "b")?.round);
	});

	it("a win in one slot does not touch another slot", () => {
		let rows = recordWin([], update("a", 1, SIDE));
		rows = recordBid(rows, update("b", 2, TOP));
		rows = recordWin(rows, update("c", 3, TOP));
		expect(row(rows, "a", SIDE)?.winner).toBe(true);
		expect(summarizeBids(rows).wins).toBe(2);
	});

	it("a win keeps the bid's CPM when the win event has none", () => {
		let rows = recordBid([], update("a", 4));
		rows = recordWin(rows, update("a", 0));
		expect(row(rows, "a")?.cpm).toBe(4);
	});

	it("a late bid of the same auction keeps the AdTell win and lost to it", () => {
		let rows = recordBid([], inAuction("a1", update("adtelligent", 5)));
		rows = recordWin(rows, inAuction("a1", update(OWN_AD_SERVER_BIDDER, 1)));
		rows = recordBid(rows, inAuction("a1", update("bidmatic", 0.13)));
		expect(row(rows, OWN_AD_SERVER_BIDDER)?.winner).toBe(true);
		expect(summarizeBids(rows)).toMatchObject({ bids: 3, wins: 1 });
		const late = row(rows, "bidmatic");
		expect(late && lossReason(late, rows)).toEqual({ kind: "own" });
	});

	it("an AdTell win before the auction's first bid survives the bids", () => {
		let rows = recordWin([], inAuction("a1", update(OWN_AD_SERVER_BIDDER, 1)));
		rows = recordBid(rows, inAuction("a1", update("adtelligent", 5)));
		rows = recordBid(rows, inAuction("a1", update("bidmatic", 0.13)));
		expect(row(rows, OWN_AD_SERVER_BIDDER)?.winner).toBe(true);
		for (const adapter of ["adtelligent", "bidmatic"]) {
			const lost = row(rows, adapter);
			expect(lost && lossReason(lost, rows)).toEqual({ kind: "own" });
		}
	});

	it("the winner's second bid in the same auction keeps its win and its CPM", () => {
		let rows = recordBid([], inAuction("a1", update("bidmatic", 0.2)));
		rows = recordWin(rows, inAuction("a1", update("bidmatic", 0.2)));
		rows = recordBid(rows, inAuction("a1", update("bidmatic", 0.1)));
		expect(rows).toHaveLength(1);
		expect(row(rows, "bidmatic")).toMatchObject({ winner: true, cpm: 0.2 });
	});

	it("a bid of a new auction ends the last auction's win", () => {
		let rows = recordWin([], inAuction("a1", update(OWN_AD_SERVER_BIDDER, 1)));
		rows = recordBid(rows, inAuction("a2", update("bidmatic", 0.13)));
		expect(summarizeBids(rows).wins).toBe(0);
		const next = row(rows, "bidmatic");
		expect(next && lossReason(next, rows)).toBeNull();
	});

	it("a win of a new auction does not explain a bid of the last one, which had no win", () => {
		let rows = recordBid([], inAuction("a1", update("adtelligent", 5)));
		rows = recordWin(rows, inAuction("a2", update(OWN_AD_SERVER_BIDDER, 1)));
		const old = row(rows, "adtelligent");
		expect(old && lossReason(old, rows)).toBeNull();
		expect(summarizeBids(rows).wins).toBe(1);
	});

	it.each([undefined, ""])(
		"a bid with no auction id (%j) after a win opens the next round",
		(auctionId) => {
			let rows = recordWin([], {
				...update(OWN_AD_SERVER_BIDDER, 1),
				auctionId,
			});
			rows = recordBid(rows, { ...update("bidmatic", 0.13), auctionId });
			expect(summarizeBids(rows).wins).toBe(0);
		},
	);

	it("moves the updated row to the end", () => {
		let rows = recordBid([], update("a", 1));
		rows = recordBid(rows, update("b", 1));
		rows = recordBid(rows, update("a", 2));
		expect(rows.map((b) => b.adapter)).toEqual(["b", "a"]);
	});
});

describe("lossReason", () => {
	it("names another bidder that won the slot", () => {
		const rows = [bid("adtelligent", 0.8, true), bid("foo", 2, false)];
		expect(lossReason(rows[1], rows)).toEqual({
			kind: "other",
			winner: "adtelligent",
		});
	});

	it("has no reason for the winner or a slot without a winner", () => {
		const won = [bid("a", 1, true)];
		expect(lossReason(won[0], won)).toBeNull();
		const open = [bid("a", 1, false), bid("b", 2, false)];
		expect(lossReason(open[0], open)).toBeNull();
	});

	it("never takes the winner of another slot", () => {
		const rows = [
			{ ...bid(OWN_AD_SERVER_BIDDER, 1, true), adUnitCode: SIDE },
			bid("adtelligent", 5, false),
		];
		expect(lossReason(rows[1], rows)).toBeNull();
	});

	it("finds a winner beyond the rows on screen", () => {
		const rows = [
			bid(OWN_AD_SERVER_BIDDER, 1, true),
			...Array.from({ length: 11 }, (_, i) => bid(`b${i}`, 2, false)),
		];
		expect(lossReason(rows[rows.length - 1], rows)).toEqual({ kind: "own" });
	});
});
