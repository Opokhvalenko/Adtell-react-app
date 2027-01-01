import { describe, expect, it } from "vitest";
import type { StatRow } from "../types";
import { withKnownBids } from "./bids";

const won: StatRow = { event: "bidWon", count: 155, bids: 0, wins: 155 };
const answer = (...rows: StatRow[]) => ({
	rows,
	totals: { count: 200, bids: 120, wins: 155, cpmAvg: 1 },
});
const bidsOf = (rows: StatRow[]) => rows.map((row) => row.bids);

describe("withKnownBids", () => {
	it("rows of one event: no 0 bids beside wins, every other number as it came", () => {
		const { rows, totals } = withKnownBids(
			answer(
				won,
				{ event: "bidWon", bids: 162, wins: 162 },
				{ event: "noBid", bids: 0, wins: 0 },
				{ event: "bidResponse", bids: 9, wins: 0 },
			),
			{},
		);
		expect(bidsOf(rows)).toEqual([null, 162, 0, 9]);
		expect(rows[0]).toEqual({ ...won, bids: null });
		expect(totals.bids).toBe(120);
	});

	it("a row with wins of both kinds: its bids are only a part, so no number", () => {
		const { rows } = withKnownBids(
			answer({ event: "bidWon", count: 1779, bids: 1762, wins: 1779 }),
			{},
		);
		expect(bidsOf(rows)).toEqual([null]);
	});

	it("an event without a name is a row of one event too", () => {
		const { rows } = withKnownBids(answer({ ...won, event: null }), {});
		expect(bidsOf(rows)).toEqual([null]);
	});

	it("rows by partner or by day keep the server's number, 0 too", () => {
		const { rows } = withKnownBids(
			answer(
				{ adapter: "prebid", bids: 0, wins: 3 },
				{ day: "2026-12-30", bids: 2, wins: 5 },
			),
			{ adapter: "prebid" },
		);
		expect(bidsOf(rows)).toEqual([0, 2]);
	});

	it("a filter by event: no row and no total has a number", () => {
		const { rows, totals } = withKnownBids(
			answer({ day: "2026-12-30", bids: 162, wins: 162 }, won),
			{ event: "bidWon" },
		);
		expect(bidsOf(rows)).toEqual([null, null]);
		expect(totals).toEqual({ count: 200, bids: null, wins: 155, cpmAvg: 1 });
	});
});
