import { describe, expect, it } from "vitest";
import { type BidInfo, summarizeBids } from "./auctionSummary";

const bid = (adapter: string, cpm: number, winner: boolean): BidInfo => ({
	adapter,
	cpm,
	currency: "USD",
	adUnitCode: "ad-top",
	winner,
});

describe("summarizeBids", () => {
	it("counts bids and wins and averages the winning CPM", () => {
		expect(
			summarizeBids([bid("a", 1, true), bid("b", 3, true), bid("c", 9, false)]),
		).toEqual({ bids: 3, wins: 2, avgWinCpm: 2 });
	});

	it("has no average before the first win", () => {
		expect(summarizeBids([bid("a", 1, false)]).avgWinCpm).toBeNull();
		expect(summarizeBids([])).toEqual({ bids: 0, wins: 0, avgWinCpm: null });
	});
});
