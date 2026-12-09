import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AuctionStats, { AUCTION_TEXT } from "./AuctionStats";

function emit(type: string, adapter: string, cpm = 1) {
	act(() => {
		window.dispatchEvent(
			new CustomEvent("ads:prebid", {
				detail: {
					ts: 1,
					type,
					payload: { adUnitCode: "ad-top", bidder: adapter, cpm },
				},
			}),
		);
	});
}

const firstBidder = () => {
	const [, firstRow] = within(screen.getByRole("table")).getAllByRole("row");
	return within(firstRow).getAllByRole("cell")[0].textContent;
};

describe("AuctionStats", () => {
	it("shows the newest bids first and says how many are hidden", () => {
		render(<AuctionStats />);
		for (let i = 1; i <= 12; i++) emit("bidResponse", `bidder-${i}`);
		expect(firstBidder()).toBe("bidder-12");
		expect(screen.getByText(AUCTION_TEXT.showing(10, 12))).toBeInTheDocument();
	});

	it("moves a bid to the top when it wins", () => {
		render(<AuctionStats />);
		emit("bidResponse", "first");
		emit("bidResponse", "second");
		emit("bidWon", "first", 2);
		expect(firstBidder()).toBe("first");
		expect(screen.getByText(AUCTION_TEXT.won)).toBeInTheDocument();
	});

	it("keeps one log row per event, even in the same millisecond", () => {
		render(<AuctionStats />);
		emit("bidResponse", "a");
		emit("bidResponse", "b");
		act(() =>
			screen.getByRole("button", { name: AUCTION_TEXT.showLog }).click(),
		);
		expect(screen.getAllByRole("listitem")).toHaveLength(2);
	});

	it("ignores an event without a payload", () => {
		render(<AuctionStats />);
		// A listener that throws does not reach dispatchEvent: jsdom reports it on window
		const errors: unknown[] = [];
		const onError = (e: ErrorEvent) => {
			e.preventDefault();
			errors.push(e.error);
		};
		window.addEventListener("error", onError);
		act(() => {
			window.dispatchEvent(new CustomEvent("ads:prebid"));
		});
		window.removeEventListener("error", onError);
		expect(errors).toEqual([]);
		expect(screen.getByText(AUCTION_TEXT.noBids)).toBeInTheDocument();
	});

	it("says «No wins yet» when bids came in but none won", () => {
		render(<AuctionStats />);
		emit("bidResponse", "solo");
		expect(screen.getAllByText(AUCTION_TEXT.noWins)).toHaveLength(2);
		emit("bidWon", "solo", 2);
		expect(screen.queryByText(AUCTION_TEXT.noWins)).toBeNull();
	});

	it("a new bid from last round's winner is not shown as won again", () => {
		render(<AuctionStats />);
		emit("bidResponse", "solo");
		emit("bidWon", "solo", 2);
		expect(screen.getByText(AUCTION_TEXT.won)).toBeInTheDocument();
		emit("bidResponse", "solo");
		expect(screen.queryByText(AUCTION_TEXT.won)).toBeNull();
	});

	it("replays the saved log oldest first: a win survives and the newest bid is on top", () => {
		// The module keeps the log newest first (unshift)
		const log = [
			{
				ts: 3,
				type: "bidResponse",
				payload: { adUnitCode: "ad-top", bidder: "late", cpm: 1 },
			},
			{
				ts: 2,
				type: "bidWon",
				payload: { adUnitCode: "ad-top", bidder: "early", cpm: 2 },
			},
			{
				ts: 1,
				type: "bidResponse",
				payload: { adUnitCode: "ad-top", bidder: "early", cpm: 2 },
			},
		];
		Object.assign(window, { __adslog: log });
		try {
			render(<AuctionStats />);
			expect(screen.getByText(AUCTION_TEXT.won)).toBeInTheDocument();
			expect(firstBidder()).toBe("late");
		} finally {
			Object.assign(window, { __adslog: undefined });
		}
	});

	it("does not let Prebid's win list re-mark a bid that came after the logged win", () => {
		const log = [
			{
				ts: 3,
				type: "bidResponse",
				payload: { adUnitCode: "ad-top", bidder: "solo", cpm: 1 },
			},
			{
				ts: 2,
				type: "bidWon",
				payload: { adUnitCode: "ad-top", bidder: "solo", cpm: 2 },
			},
			{
				ts: 1,
				type: "bidResponse",
				payload: { adUnitCode: "ad-top", bidder: "solo", cpm: 2 },
			},
		];
		Object.assign(window, {
			__adslog: log,
			pbjs: {
				getAllWinningBids: () => [
					{ adUnitCode: "ad-top", bidder: "solo", cpm: 2 },
				],
			},
		});
		try {
			render(<AuctionStats />);
			expect(screen.queryByText(AUCTION_TEXT.won)).toBeNull();
		} finally {
			Object.assign(window, { __adslog: undefined, pbjs: undefined });
		}
	});

	it("uses Prebid's win list when the log has no wins", () => {
		Object.assign(window, {
			pbjs: {
				getAllWinningBids: () => [
					{ adUnitCode: "ad-top", bidder: "solo", cpm: 2 },
				],
			},
		});
		try {
			render(<AuctionStats />);
			expect(screen.getByText(AUCTION_TEXT.won)).toBeInTheDocument();
		} finally {
			Object.assign(window, { pbjs: undefined });
		}
	});
});
