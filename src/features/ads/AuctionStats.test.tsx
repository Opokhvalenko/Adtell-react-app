import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	INLINE_SLOT_ID,
	LEFT_SLOT_ID,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";
import { PHONE_QUERY } from "@/lib/useMediaQuery";
import { ADS_LOG_MAX, pushAdsLog } from "../../../modules/adsLog.js";
import AuctionStats from "./AuctionStats";
import { OWN_AD_SERVER_BIDDER } from "./auctionNames";
import { AUCTION_TEXT } from "./auctionText";

function emit(
	type: string,
	adapter: string,
	cpm = 1,
	adUnitCode = TOP_SLOT_ID,
	auctionId?: string,
) {
	act(() => {
		window.dispatchEvent(
			new CustomEvent("ads:prebid", {
				detail: {
					ts: 1,
					type,
					payload: { adUnitCode, bidder: adapter, cpm, auctionId },
				},
			}),
		);
	});
}

const firstBidder = () => {
	const [, firstRow] = within(screen.getByRole("table")).getAllByRole("row");
	return within(firstRow).getByRole("rowheader").textContent;
};

/** The row of one bidder (its display name is the row header). */
const bidderRow = (name: string) => {
	const header = screen.getByRole("rowheader", { name });
	const tr = header.closest("tr");
	if (!tr) throw new Error(`no row for ${name}`);
	return tr;
};

/** Opens the log that has one event; jsdom does not fire `toggle` itself. */
function openLog() {
	fireEvent.click(screen.getByRole("button", { name: AUCTION_TEXT.showLog }));
	const row = screen.getByRole("listitem");
	const details = row.querySelector("details");
	if (!details) throw new Error("no details in the row");
	const toggle = (open: boolean) => {
		details.open = open;
		fireEvent(details, new Event("toggle"));
	};
	return { row, toggle };
}

describe("AuctionStats", () => {
	describe("the table without bids", () => {
		const shown = () =>
			[AUCTION_TEXT.noBids, AUCTION_TEXT.noBidsThisTime].filter((text) =>
				screen.queryByText(text),
			);
		const turns = (...types: string[]) => {
			for (const type of types) emit(type, "");
		};

		it("says so only when the auction is over, and waits again in the next one", () => {
			expect(AUCTION_TEXT.noBidsThisTime).toBe(
				"No bids this time. Run the auction again.",
			);
			render(<AuctionStats />);
			expect(shown()).toEqual([AUCTION_TEXT.noBids]);
			turns("hb:addAdUnits", "hb:auctionInit", "hb:noBid");
			expect(shown()).toEqual([AUCTION_TEXT.noBids]);
			// Our own ad server can still answer
			turns("hb:auctionEnd");
			expect(shown()).toEqual([AUCTION_TEXT.noBids]);
			expect(screen.getByText(AUCTION_TEXT.live)).toBeInTheDocument();
			const spoken = screen.getByRole("status");
			expect(spoken).toBeEmptyDOMElement();
			turns("hb:bidsBackHandler:none");
			expect(shown()).toEqual([AUCTION_TEXT.noBidsThisTime]);
			expect(spoken).toHaveTextContent("No bids this time.");
			expect(screen.queryByText(AUCTION_TEXT.live)).toBeNull();

			turns("hb:addAdUnits");
			expect(spoken).toBeEmptyDOMElement();
			expect(shown()).toEqual([AUCTION_TEXT.noBids]);
			expect(screen.getByText(AUCTION_TEXT.live)).toBeInTheDocument();
			emit("hb:bidResponse", "adtelligent", 5);
			turns("hb:bidsBackHandler:none");
			expect(shown()).toEqual([]);
		});

		it.each([
			"hb:directSold:shown",
			"hb:bidsBackHandler",
			"hb:bidsBackHandler:late",
		])(
			"waits for the win of an ad that is being drawn (%s), also when the other slot stays empty",
			(chosen) => {
				render(<AuctionStats />);
				turns("hb:addAdUnits", "hb:auctionEnd", chosen);
				turns("hb:bidsBackHandler:none");
				expect(shown()).toEqual([AUCTION_TEXT.noBids]);
				emit("hb:bidWon", OWN_AD_SERVER_BIDDER);
				expect(shown()).toEqual([]);
			},
		);

		it("does not take the end of another page's auction for its own", () => {
			render(<AuctionStats />);
			turns("hb:auctionEnd", "hb:bidsBackHandler:none");
			expect(shown()).toEqual([AUCTION_TEXT.noBids]);
		});
	});

	describe("a new auction", () => {
		const OWN = OWN_AD_SERVER_BIDDER;
		const PAGE = [TOP_SLOT_ID, RIGHT_SLOT_ID];
		type Logged = { ts: number; type: string; payload: unknown };
		const units = (codes: string[]): Logged => ({
			ts: 1,
			type: "hb:addAdUnits",
			payload: codes.map((code) => ({ code })),
		});
		const init = (auctionId: string, adUnitCodes: string[]): Logged => ({
			ts: 1,
			type: "hb:auctionInit",
			payload: { auctionId, adUnitCodes },
		});
		const none = (adUnitCodes: string[]): Logged => ({
			ts: 1,
			type: "hb:bidsBackHandler:none",
			payload: { adUnitCodes },
		});
		const event = (
			type: string,
			bidder: string,
			adUnitCode: string,
			auctionId: string,
			cpm = 1,
		): Logged => ({
			ts: 1,
			type,
			payload: { adUnitCode, bidder, cpm, currency: "USD", auctionId },
		});
		const bid = (...of: [string, string, string, number?]) =>
			event("hb:bidResponse", ...of);
		const win = (...of: [string, string, string, number?]) =>
			event("hb:bidWon", ...of);
		const send = (...events: Logged[]) =>
			act(() => {
				for (const detail of events)
					window.dispatchEvent(new CustomEvent("ads:prebid", { detail }));
			});
		/** Every row as «bidder, slot, price», the newest first. */
		const rows = () =>
			screen.queryAllByRole("rowheader").map((header) =>
				[...(header.closest("tr")?.cells ?? [])]
					.slice(0, 3)
					.map((cell) => cell.textContent)
					.join(", "),
			);
		const total = (label: string) =>
			screen.getByText(label).parentElement?.querySelector("dd")?.textContent;
		const totals = () => [
			total(AUCTION_TEXT.bids),
			total(AUCTION_TEXT.wins),
			total(AUCTION_TEXT.avgCpm),
		];
		const wonBoth = (id: string) => [
			units(PAGE),
			init(id, PAGE),
			bid("adtelligent", TOP_SLOT_ID, id, 5),
			win(OWN, TOP_SLOT_ID, id, 2),
			win(OWN, RIGHT_SLOT_ID, id, 3),
		];

		afterEach(() => {
			Object.assign(window, { __adslog: undefined });
		});

		it("without bids, after one with wins: no old rows, totals of zero, and it says so; the log keeps every event", () => {
			render(<AuctionStats />);
			send(...wonBoth("a1"));
			expect(totals()).toEqual(["3", "2", "2.50 USD"]);

			send(units(PAGE));
			expect(rows()).toEqual([]);
			expect(screen.getByText(AUCTION_TEXT.noBids)).toBeInTheDocument();
			send(init("a2", PAGE), none(PAGE));
			expect(totals()).toEqual(["0", "0", "—"]);
			expect(screen.getByText(AUCTION_TEXT.noBidsThisTime)).toBeInTheDocument();

			fireEvent.click(
				screen.getByRole("button", { name: AUCTION_TEXT.showLog }),
			);
			expect(screen.getAllByRole("listitem")).toHaveLength(8);
		});

		it.each([
			["before Prebid names the new one", false],
			["after Prebid named the new one", true],
		])("a late bid and a late win of the old one stay out, %s", (_, named) => {
			render(<AuctionStats />);
			send(...wonBoth("a1"), units(PAGE));
			if (named) send(init("a2", PAGE));
			send(
				bid("bidmatic", RIGHT_SLOT_ID, "a1", 0.2),
				win("adtelligent", TOP_SLOT_ID, "a1", 5),
			);
			expect(rows()).toEqual([]);
			expect(totals()).toEqual(["0", "0", "—"]);

			if (!named) send(init("a2", PAGE));
			send(bid("bidmatic", RIGHT_SLOT_ID, "a2", 0.3));
			expect(rows()).toEqual(["Bidmatic, 300×250 box, 0.30 USD"]);
		});

		it("for one slot only: the other keeps its result, and still takes its own late bid", () => {
			render(<AuctionStats />);
			send(
				...wonBoth("a1"),
				units([RIGHT_SLOT_ID]),
				init("a2", [RIGHT_SLOT_ID]),
				none([RIGHT_SLOT_ID]),
			);
			expect(rows()).toEqual([
				"AdTell ad, Banner, 2.00 USD",
				"Adtelligent, Banner, 5.00 USD",
			]);
			expect(screen.getAllByText(AUCTION_TEXT.won)).toHaveLength(1);
			send(bid("bidmatic", TOP_SLOT_ID, "a1", 0.1));
			expect(rows()).toHaveLength(3);
			expect(screen.getAllByText(AUCTION_TEXT.won)).toHaveLength(1);
		});

		it("our own ad has no bid, only a win: it stays when it comes before Prebid names the auction", () => {
			render(<AuctionStats />);
			send(
				...wonBoth("a1"),
				units(PAGE),
				win(OWN, TOP_SLOT_ID, "a2", 4),
				init("a2", PAGE),
			);
			expect(rows()).toEqual(["AdTell ad, Banner, 4.00 USD"]);
			send(win(OWN, RIGHT_SLOT_ID, "a2", 6));
			expect(totals()).toEqual(["2", "2", "5.00 USD"]);
		});

		it("opened after several auctions: the last result of each slot of this page, not a mix", () => {
			const home = [TOP_SLOT_ID, LEFT_SLOT_ID, INLINE_SLOT_ID];
			const happened = [
				units(home),
				init("h1", home),
				bid("adtelligent", TOP_SLOT_ID, "h1", 9),
				win(OWN, LEFT_SLOT_ID, "h1", 1),
				win(OWN, INLINE_SLOT_ID, "h1", 1),
				...wonBoth("a1"),
				units([RIGHT_SLOT_ID]),
				init("a2", [RIGHT_SLOT_ID]),
				win("adtelligent", TOP_SLOT_ID, "h1", 9),
				bid("bidmatic", RIGHT_SLOT_ID, "a2", 0.2),
			];
			// The module keeps the log newest first
			Object.assign(window, { __adslog: happened.reverse() });
			render(
				<StrictMode>
					<AuctionStats />
				</StrictMode>,
			);
			expect(rows()).toEqual([
				"Bidmatic, 300×250 box, 0.20 USD",
				"AdTell ad, Banner, 2.00 USD",
				"Adtelligent, Banner, 5.00 USD",
			]);
			expect(totals()).toEqual(["3", "1", "2.00 USD"]);
		});

		it("Prebid's own win list: a win of an older auction stays out", () => {
			const wins = [
				{ adUnitCode: TOP_SLOT_ID, bidder: "old", cpm: 1, auctionId: "a1" },
				{ adUnitCode: TOP_SLOT_ID, bidder: "new", cpm: 2, auctionId: "a2" },
			];
			Object.assign(window, {
				__adslog: [init("a2", PAGE), units(PAGE)],
				pbjs: { getAllWinningBids: () => wins },
			});
			try {
				render(<AuctionStats />);
				expect(rows()).toEqual(["new, Banner, 2.00 USD"]);
			} finally {
				Object.assign(window, { pbjs: undefined });
			}
		});

		it("a log cut in the middle of an auction: Prebid's start is enough to drop the older rows", () => {
			Object.assign(window, {
				__adslog: [
					bid("bidmatic", RIGHT_SLOT_ID, "a2", 0.2),
					init("a2", PAGE),
					win(OWN, TOP_SLOT_ID, "a1", 2),
				],
			});
			render(<AuctionStats />);
			expect(rows()).toEqual(["Bidmatic, 300×250 box, 0.20 USD"]);
		});
	});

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

	it("the log says each event in words and holds its JSON only while the line is open", () => {
		render(<AuctionStats />);
		emit("hb:bidResponse", "adtelligent", 5, RIGHT_SLOT_ID, "auction-42");
		const { row, toggle } = openLog();
		expect(row).toHaveTextContent(
			/^\d{2}:\d{2}:\d{2} · Adtelligent bid 5\.00 USD for the 300×250 box$/,
		);
		toggle(true);
		expect(row).toHaveTextContent('"auctionId": "auction-42"');
		toggle(false);
		expect(row).not.toHaveTextContent("auction-42");
	});

	it("the log opens right under its button and says how many events there were in all", () => {
		render(<AuctionStats />);
		for (let i = 1; i <= 20; i++) emit("hb:noBid", "a");
		const button = screen.getByRole("button", { name: AUCTION_TEXT.showLog });
		fireEvent.click(button);
		const log = button.nextElementSibling;
		expect(log).toHaveAttribute("id", button.getAttribute("aria-controls"));
		// All 20 are on the page: nothing to say
		expect(screen.getAllByRole("listitem")).toHaveLength(20);
		expect(screen.queryByText(/^Latest/)).toBeNull();

		emit("hb:noBid", "a");
		expect(screen.getAllByRole("listitem")).toHaveLength(20);
		expect(screen.getByText("Latest 20 of 21 events")).toBeInTheDocument();
		// The page keeps 100 events, the count goes on
		for (let i = 22; i <= 105; i++) emit("hb:noBid", "a");
		expect(screen.getByText("Latest 20 of 105 events")).toBeInTheDocument();
	});

	it("an unknown event shows its name; a payload that contains itself does not break the page", () => {
		render(<AuctionStats />);
		const looped: Record<string, unknown> = { adUnitCode: TOP_SLOT_ID };
		looped.self = looped;
		act(() => {
			window.dispatchEvent(
				new CustomEvent("ads:prebid", {
					detail: { ts: 1, type: "hb:somethingNew", payload: looped },
				}),
			);
		});
		const { row, toggle } = openLog();
		expect(row).toHaveTextContent(/· hb:somethingNew$/);
		toggle(true);
		expect(row).toHaveTextContent("[Circular]");
	});

	it.each([undefined, null, 7, {}])(
		"an event whose type is not a text (%s) does not break the open log",
		(type) => {
			render(<AuctionStats />);
			act(() => {
				window.dispatchEvent(
					new CustomEvent("ads:prebid", { detail: { ts: "?", type } }),
				);
			});
			expect(openLog().row).toHaveTextContent(/· Unknown event$/);
		},
	);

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
		const hints = screen.getAllByText(AUCTION_TEXT.noWins);
		expect(hints).toHaveLength(2);
		for (const hint of hints)
			expect(hint).toHaveAttribute("aria-hidden", "false");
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

	it("a bid that answers after an AdTell win in the same auction leaves both slots won", () => {
		render(<AuctionStats />);
		const own = OWN_AD_SERVER_BIDDER;
		// The order seen live: Bidmatic answers last, after our own ad took the box
		emit("bidResponse", "adtelligent", 0.5, TOP_SLOT_ID, "a1");
		emit("bidWon", own, 2, TOP_SLOT_ID, "a1");
		emit("bidResponse", "adtelligent", 0.5, RIGHT_SLOT_ID, "a1");
		emit("bidWon", own, 3, RIGHT_SLOT_ID, "a1");
		emit("bidResponse", "bidmatic", 0.13, RIGHT_SLOT_ID, "a1");
		expect(screen.getAllByText(AUCTION_TEXT.won)).toHaveLength(2);
		expect(screen.getAllByText(AUCTION_TEXT.lostToOwn)).toHaveLength(3);
		expect(screen.getByText("2.50")).toBeInTheDocument();
	});

	it("an AdTell win before the first bid of its auction stays won when the bid comes", () => {
		render(<AuctionStats />);
		emit("bidWon", OWN_AD_SERVER_BIDDER, 3, RIGHT_SLOT_ID, "a1");
		emit("bidResponse", "bidmatic", 0.13, RIGHT_SLOT_ID, "a1");
		expect(screen.getByText(AUCTION_TEXT.won)).toBeInTheDocument();
		expect(screen.getByText(AUCTION_TEXT.lostToOwn)).toBeInTheDocument();
	});

	it("replays the saved log oldest first: a win survives and the newest bid is on top", () => {
		// The module keeps the log newest first (unshift)
		const log = [
			{
				ts: 3,
				type: "bidResponse",
				// Another slot: in the same slot a bid after a win opens the next round
				payload: { adUnitCode: RIGHT_SLOT_ID, bidder: "late", cpm: 1 },
			},
			{
				ts: 2,
				type: "bidWon",
				payload: { adUnitCode: TOP_SLOT_ID, bidder: "early", cpm: 2 },
			},
			{
				ts: 1,
				type: "bidResponse",
				payload: { adUnitCode: TOP_SLOT_ID, bidder: "early", cpm: 2 },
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
				payload: { adUnitCode: TOP_SLOT_ID, bidder: "solo", cpm: 1 },
			},
			{
				ts: 2,
				type: "bidWon",
				payload: { adUnitCode: TOP_SLOT_ID, bidder: "solo", cpm: 2 },
			},
			{
				ts: 1,
				type: "bidResponse",
				payload: { adUnitCode: TOP_SLOT_ID, bidder: "solo", cpm: 2 },
			},
		];
		Object.assign(window, {
			__adslog: log,
			pbjs: {
				getAllWinningBids: () => [
					{ adUnitCode: TOP_SLOT_ID, bidder: "solo", cpm: 2 },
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
					{ adUnitCode: TOP_SLOT_ID, bidder: "solo", cpm: 2 },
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
	it("explains the rule before the first auction", () => {
		render(<AuctionStats />);
		expect(screen.getByText(AUCTION_TEXT.howItWorks)).toBeInTheDocument();
		expect(screen.getByText(AUCTION_TEXT.noBids)).toBeInTheDocument();
	});

	it("says a bid lost to an AdTell ad once the ad has rendered", () => {
		render(<AuctionStats />);
		emit("bidResponse", "adtelligent", 5, RIGHT_SLOT_ID);
		expect(
			within(bidderRow("Adtelligent")).getByText(AUCTION_TEXT.notWon),
		).toBeInTheDocument();

		emit("bidWon", OWN_AD_SERVER_BIDDER, 1, RIGHT_SLOT_ID);
		const lost = bidderRow("Adtelligent");
		expect(within(lost).getByText(AUCTION_TEXT.lostToOwn)).toBeInTheDocument();
		expect(within(lost).getByText("300×250 box")).toBeInTheDocument();
		expect(
			within(bidderRow("AdTell ad")).getByText(AUCTION_TEXT.won),
		).toBeInTheDocument();
	});

	it("keeps one winner per slot when the next round has no AdTell ad", () => {
		render(<AuctionStats />);
		emit("bidResponse", "adtelligent", 5, RIGHT_SLOT_ID);
		emit("bidWon", OWN_AD_SERVER_BIDDER, 1, RIGHT_SLOT_ID);
		emit("bidResponse", "adtelligent", 5, RIGHT_SLOT_ID);
		emit("bidWon", "adtelligent", 5, RIGHT_SLOT_ID);

		expect(screen.getAllByText(AUCTION_TEXT.won)).toHaveLength(1);
		expect(
			within(bidderRow("Adtelligent")).getByText(AUCTION_TEXT.won),
		).toBeInTheDocument();
		// Last round's AdTell row is not explained by this round's winner
		expect(
			within(bidderRow("AdTell ad")).getByText(AUCTION_TEXT.notWon),
		).toBeInTheDocument();
	});

	it("shows the Status header and the currency on the average tile", () => {
		render(<AuctionStats />);
		emit("bidWon", "solo", 1.5);
		const status = screen.getByRole("columnheader", {
			name: AUCTION_TEXT.colStatus,
		});
		expect(status.querySelector(".sr-only")).toBeNull();
		expect(status).not.toHaveClass("sr-only");

		const avgCpm = screen.getByText(AUCTION_TEXT.avgCpm).parentElement;
		if (!avgCpm) throw new Error("no average tile");
		expect(within(avgCpm).getByText("1.50")).toBeInTheDocument();
		expect(within(avgCpm).getByText("USD")).toBeInTheDocument();
	});

	it("names the average tile after all wins, and no pill says «test bidders»", () => {
		render(<AuctionStats />);
		expect(screen.getByText("Avg winning CPM")).toBeInTheDocument();
		expect(screen.queryByText(/test bidders/i)).toBeNull();
	});

	it("marks an AdTell win as Direct and counts it in the average", () => {
		render(<AuctionStats />);
		emit("bidWon", OWN_AD_SERVER_BIDDER, 0, RIGHT_SLOT_ID);
		emit("bidWon", "adtelligent", 2, TOP_SLOT_ID);

		expect(
			within(bidderRow("AdTell ad")).getByText(AUCTION_TEXT.direct),
		).toBeInTheDocument();
		expect(
			within(bidderRow("Adtelligent")).queryByText(AUCTION_TEXT.direct),
		).toBeNull();
		expect(
			within(bidderRow("Adtelligent")).getByText(AUCTION_TEXT.won),
		).toBeInTheDocument();

		const avgCpm = screen.getByText(AUCTION_TEXT.avgCpm).parentElement;
		if (!avgCpm) throw new Error("no average tile");
		expect(within(avgCpm).getByText("1.00")).toBeInTheDocument();
	});

	it("with only AdTell wins: the wins count them, their CPM is the average, no «No wins yet»", () => {
		render(<AuctionStats />);
		emit("bidResponse", "adtelligent", 5, RIGHT_SLOT_ID);
		emit("bidWon", OWN_AD_SERVER_BIDDER, 0, RIGHT_SLOT_ID);

		const wins = screen.getByText(AUCTION_TEXT.wins).parentElement;
		if (!wins) throw new Error("no wins tile");
		expect(within(wins).getByText("1")).toBeInTheDocument();
		const avgCpm = screen.getByText(AUCTION_TEXT.avgCpm).parentElement;
		if (!avgCpm) throw new Error("no average tile");
		expect(within(avgCpm).getByText("0.00")).toBeInTheDocument();
		expect(within(avgCpm).getByText("USD")).toBeInTheDocument();
		expect(screen.queryByText(AUCTION_TEXT.noWins)).toBeNull();
	});

	it("has no average across currencies", () => {
		render(<AuctionStats />);
		emit("bidWon", "a", 1, TOP_SLOT_ID);
		act(() => {
			window.dispatchEvent(
				new CustomEvent("ads:prebid", {
					detail: {
						ts: 1,
						type: "bidWon",
						payload: {
							adUnitCode: RIGHT_SLOT_ID,
							bidder: "b",
							cpm: 2,
							currency: "EUR",
						},
					},
				}),
			);
		});
		const avgCpm = screen.getByText(AUCTION_TEXT.avgCpm).parentElement;
		if (!avgCpm) throw new Error("no average tile");
		expect(within(avgCpm).getByText("—")).toBeInTheDocument();
		expect(
			within(avgCpm).getByText(AUCTION_TEXT.mixedCurrencies),
		).toBeInTheDocument();
	});
	it("treats an empty currency as USD", () => {
		render(<AuctionStats />);
		act(() => {
			window.dispatchEvent(
				new CustomEvent("ads:prebid", {
					detail: {
						ts: 1,
						type: "bidWon",
						payload: {
							adUnitCode: TOP_SLOT_ID,
							bidder: "a",
							cpm: 2,
							currency: "",
						},
					},
				}),
			);
		});
		const avgCpm = screen.getByText(AUCTION_TEXT.avgCpm).parentElement;
		if (!avgCpm) throw new Error("no average tile");
		expect(within(avgCpm).getByText("USD")).toBeInTheDocument();
		expect(screen.queryByText(AUCTION_TEXT.mixedCurrencies)).toBeNull();
	});

	it("keeps one winner when Prebid's win list has two wins in one slot", () => {
		Object.assign(window, {
			pbjs: {
				getAllWinningBids: () => [
					{ adUnitCode: TOP_SLOT_ID, bidder: "first", cpm: 1 },
					{ adUnitCode: TOP_SLOT_ID, bidder: "second", cpm: 2 },
				],
			},
		});
		try {
			render(<AuctionStats />);
			expect(screen.getAllByText(AUCTION_TEXT.won)).toHaveLength(1);
			expect(
				within(bidderRow("second")).getByText(AUCTION_TEXT.won),
			).toBeInTheDocument();
			// The first win is an older round: the second winner does not explain it
			expect(
				within(bidderRow("first")).getByText(AUCTION_TEXT.notWon),
			).toBeInTheDocument();
		} finally {
			Object.assign(window, { pbjs: undefined });
		}
	});

	it("replays a two-round log once per slot under StrictMode", () => {
		// Newest first, as the module keeps it: round 2 Adtelligent won, round 1 the AdTell ad
		const at = (type: string, bidder: string, cpm: number) => ({
			ts: 1,
			type,
			payload: { adUnitCode: RIGHT_SLOT_ID, bidder, cpm },
		});
		const log = [
			at("hb:bidWon", "adtelligent", 5),
			at("hb:bidResponse", "adtelligent", 5),
			at("hb:bidWon", OWN_AD_SERVER_BIDDER, 1),
			at("hb:bidResponse", "adtelligent", 5),
		];
		Object.assign(window, { __adslog: log });
		try {
			render(
				<StrictMode>
					<AuctionStats />
				</StrictMode>,
			);
			expect(screen.getAllByText(AUCTION_TEXT.won)).toHaveLength(1);
			expect(
				within(bidderRow("Adtelligent")).getByText(AUCTION_TEXT.won),
			).toBeInTheDocument();
			expect(
				within(bidderRow("AdTell ad")).getByText(AUCTION_TEXT.notWon),
			).toBeInTheDocument();
			const wins = screen.getByText(AUCTION_TEXT.wins).parentElement;
			expect(wins && within(wins).getByText("1")).toBeInTheDocument();
		} finally {
			Object.assign(window, { __adslog: undefined });
		}
	});
	it("after the log is trimmed it shows the newest bids and forgets the oldest", () => {
		const at = (type: string, bidder?: string) => ({
			ts: 1,
			type,
			payload: bidder ? { adUnitCode: TOP_SLOT_ID, bidder, cpm: 1 } : {},
		});
		// A long session, logged through the module's own cap
		Object.assign(window, { __adslog: [] });
		pushAdsLog(at("hb:bidResponse", "oldest"), ADS_LOG_MAX);
		for (let i = 0; i < ADS_LOG_MAX - 1; i++)
			pushAdsLog(at("hb:auctionInit"), ADS_LOG_MAX);
		pushAdsLog(at("hb:bidResponse", "newest"), ADS_LOG_MAX);
		try {
			render(<AuctionStats />);
			expect(firstBidder()).toBe("newest");
			expect(screen.queryByRole("rowheader", { name: "oldest" })).toBeNull();
		} finally {
			Object.assign(window, { __adslog: undefined });
		}
	});
});

describe("AuctionStats on a phone", () => {
	beforeEach(() => {
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query === PHONE_QUERY,
			addEventListener: () => {},
			removeEventListener: () => {},
		}));
	});
	afterEach(() => vi.unstubAllGlobals());

	it("the status stands under the bidder's name, once, and the table has three columns", () => {
		render(<AuctionStats />);
		emit("bidResponse", "adtelligent", 5, RIGHT_SLOT_ID);
		emit("bidWon", OWN_AD_SERVER_BIDDER, 1, RIGHT_SLOT_ID);

		expect(
			screen.getAllByRole("columnheader").map((th) => th.textContent),
		).toEqual([
			AUCTION_TEXT.colBidder,
			AUCTION_TEXT.colSlot,
			AUCTION_TEXT.colCpm,
		]);
		const [own, lost] = screen.getAllByRole("rowheader");
		expect(own).toHaveTextContent(/^AdTell ad\s*Won\s*Direct$/);
		expect(lost).toHaveTextContent(/^Adtelligent\s*Lost to an AdTell ad$/);
		// The row is named by its bidder alone
		expect(lost).toHaveAttribute("abbr", "Adtelligent");
		expect(screen.getAllByText(AUCTION_TEXT.lostToOwn)).toHaveLength(1);
	});
});
